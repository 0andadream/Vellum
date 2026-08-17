// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {InvoiceNFT} from "./InvoiceNFT.sol";

/// @title VellumPool — pooled vINV shares over AI-verified invoice NFTs
/// @author Vellum (BuildX AI Season)
/// @notice Turns illiquid per-invoice NFTs into a single ERC-20 (`vINV`) that can
///         pair with USDC on an OKX DEX-compatible AMM.
///
/// @dev # Why this exists
///      `InvoiceNFT` is one token per receivable. That is the right *identity*
///      primitive (provenance, AI hash, face, risk) but a terrible *trading*
///      primitive — each sale is a one-off. VellumPool lets a holder deposit a
///      PASS-gated NFT and receive fungible `vINV` minted against a
///      risk-adjusted book value. `vINV` is a vanilla ERC-20: no transfer
///      hooks, no pause, no allow-list — so a vINV/USDC pool on OKX DEX can
///      produce continuous volume.
///
///      # Accounting (demo-grade, not a fund)
///      - `poolValue`  — NAV backing outstanding vINV, in USDC 6-decimal units.
///      - `bufferValue`— first-loss reserve. Each deposit skims `bufferBps`
///                       of its adjusted value into this bucket.
///      - `cash`       — USDC actually sitting in the contract (from mocked
///                       repayments). Redeem pays from `cash` at current NAV.
///
///      On deposit: `adjusted = face * (10_000 - riskScore * 50) / 10_000`
///      (risk 0 → 0% haircut, risk 100 → 50% haircut). Then
///      `buffer = adjusted * bufferBps / 10_000`, `credit = adjusted - buffer`.
///      vINV minted is `credit` on an empty pool, otherwise
///      `credit * totalSupply / poolValue`.
///
///      On mocked repayment: USDC is pulled in; this invoice's buffer is
///      released into NAV (it paid, so the reserve is not needed). Surplus
///      vs the risk-adjusted book raises NAV.
///
///      On mocked default: the invoice's book is wiped. Remaining shared
///      buffer recapitalises NAV first; any uncovered credited value hits
///      `poolValue` (vINV trades down). This is the "what if the AI is
///      wrong" answer — a demo first-loss pad, not insurance.
///
///      InvoiceNFT is not modified. Any token that exists on that contract
///      was minted only after the Grok verifier signed a PASS.
contract VellumPool is ERC20, IERC721Receiver, ReentrancyGuard, Ownable {
    using SafeERC20 for IERC20;

    // ─── Types ──────────────────────────────────────────────────────────────

    /// @notice Lifecycle of an NFT sitting in the pool.
    enum Status {
        None,
        Active,
        Repaid,
        Defaulted
    }

    /// @notice Book-keeping for one deposited invoice NFT.
    /// @dev All money fields are USDC 6-decimal units, matching `InvoiceNFT.faceValue`.
    struct Position {
        address depositor;
        uint128 faceValue;
        uint128 adjustedValue;
        uint128 creditedValue;
        uint128 bufferedValue;
        uint64 riskScore;
        uint64 dueDate;
        Status status;
    }

    // ─── Immutables / config ────────────────────────────────────────────────

    /// @notice The only NFT this pool will accept. Mint on that contract is AI-gated.
    InvoiceNFT public immutable invoiceNft;

    /// @notice Settlement asset. Native Circle USDC on X Layer mainnet; MockUSDC on testnet.
    IERC20 public immutable usdc;

    /// @notice Basis points of each deposit's *adjusted* value swept into the first-loss buffer.
    /// @dev 500 = 5%. Owner-settable, capped at {MAX_BUFFER_BPS}.
    uint16 public bufferBps;

    /// @notice Hard cap on {bufferBps} — 10%. Demo reserve, not a solvency guarantee.
    uint16 public constant MAX_BUFFER_BPS = 1_000;

    /// @notice Risk haircut per risk-score point, in bps. Score 20 → 1_000 bps = 10% off face.
    uint16 public constant RISK_HAIRCUT_PER_POINT_BPS = 50;

    // ─── Live books ─────────────────────────────────────────────────────────

    /// @notice NAV backing vINV, USDC 6-dec. Redeem value is `shares * poolValue / totalSupply`.
    uint256 public poolValue;

    /// @notice Shared first-loss reserve, USDC 6-dec. Eaten before NAV on a default.
    uint256 public bufferValue;

    /// @notice USDC actually held. Repayments increase this; redeem decreases it.
    uint256 public cash;

    /// @notice Per-tokenId position. `status == None` means the NFT is not in the pool.
    mapping(uint256 tokenId => Position) public positions;

    /// @notice Token ids currently or historically deposited, for demo UIs.
    uint256[] public depositedIds;

    // ─── Events ─────────────────────────────────────────────────────────────

    /// @notice An AI-verified invoice NFT was deposited and vINV was minted.
    event Deposited(
        uint256 indexed tokenId,
        address indexed depositor,
        uint256 faceValue,
        uint256 adjustedValue,
        uint256 creditedValue,
        uint256 bufferedValue,
        uint256 sharesMinted
    );

    /// @notice Oracle/admin recorded a repayment. USDC moved into the pool.
    event Repaid(uint256 indexed tokenId, uint256 usdcIn, uint256 bufferReleased, uint256 surplus);

    /// @notice Oracle/admin flagged a default. Buffer absorbed first, then NAV.
    event Defaulted(uint256 indexed tokenId, uint256 bufferAbsorbed, uint256 navLoss);

    /// @notice A holder burned vINV for USDC at the current NAV.
    event Redeemed(address indexed account, uint256 shares, uint256 usdcOut);

    /// @notice Future deposits will skim a different buffer rate.
    event BufferBpsUpdated(uint16 previous, uint16 current);

    // ─── Errors ─────────────────────────────────────────────────────────────

    error ZeroAddress();
    error ZeroAmount();
    error NotOwner();
    error UnknownNft();
    error AlreadyDeposited();
    error NotActive();
    error InvalidBuffer();
    error InsufficientCash();
    error ZeroCredit();

    // ─── Constructor ────────────────────────────────────────────────────────

    /// @param invoiceNft_ Existing {InvoiceNFT}. Not deployed or upgraded here.
    /// @param usdc_       USDC used for mocked repayment and redeem.
    /// @param initialOwner Admin/oracle for repay, default, and buffer updates.
    /// @param bufferBps_  Initial first-loss skim, e.g. 500 = 5%.
    constructor(address invoiceNft_, address usdc_, address initialOwner, uint16 bufferBps_)
        ERC20("Vellum Invoice Share", "vINV")
        Ownable(initialOwner)
    {
        if (invoiceNft_ == address(0) || usdc_ == address(0) || initialOwner == address(0)) {
            revert ZeroAddress();
        }
        if (bufferBps_ > MAX_BUFFER_BPS) revert InvalidBuffer();
        invoiceNft = InvoiceNFT(invoiceNft_);
        usdc = IERC20(usdc_);
        bufferBps = bufferBps_;
    }

    /// @notice vINV uses 6 decimals so 1 vINV ≈ 1 USDC of book at a 1.0 NAV.
    function decimals() public pure override returns (uint8) {
        return 6;
    }

    // ─── Views ──────────────────────────────────────────────────────────────

    /// @notice Risk-adjusted book of an NFT still sitting with its holder (pre-deposit).
    /// @dev `adjusted = face * (10_000 - riskScore * 50) / 10_000`.
    function quoteAdjusted(uint256 tokenId) public view returns (uint256 adjusted) {
        (,, uint64 riskScore, uint128 faceValue,,) = invoiceNft.assets(tokenId);
        adjusted = _adjust(faceValue, riskScore);
    }

    /// @notice How many vINV `tokenId` would mint *right now* (before the deposit).
    function previewDeposit(uint256 tokenId) external view returns (uint256 shares, uint256 credit, uint256 buffer) {
        uint256 adjusted = quoteAdjusted(tokenId);
        buffer = (adjusted * bufferBps) / 10_000;
        credit = adjusted - buffer;
        shares = _sharesForCredit(credit);
    }

    /// @notice USDC a redeem of `shares` would pay, if enough cash is on hand.
    function previewRedeem(uint256 shares) public view returns (uint256 usdcOut) {
        uint256 supply = totalSupply();
        if (shares == 0 || supply == 0 || poolValue == 0) return 0;
        usdcOut = (shares * poolValue) / supply;
    }

    /// @notice Number of NFTs that have ever been deposited (active + terminal).
    function depositedCount() external view returns (uint256) {
        return depositedIds.length;
    }

    // ─── Deposit ────────────────────────────────────────────────────────────

    /// @notice Lock a verified invoice NFT and mint vINV against its risk-adjusted book.
    /// @dev Caller must `approve` this contract on {InvoiceNFT} first.
    ///      Only `InvoiceNFT` tokens are accepted. Existence of the token *is*
    ///      the AI-PASS check — `InvoiceNFT.mintWithAuth` will not mint a fail.
    ///      Checks-effects-interactions: books update before the NFT transfer
    ///      completes the mint; the ERC-20 mint is the last external write
    ///      besides the NFT pull (which is the input asset).
    /// @param tokenId The InvoiceNFT id to deposit.
    /// @return shares vINV minted to `msg.sender`.
    function deposit(uint256 tokenId) external nonReentrant returns (uint256 shares) {
        if (positions[tokenId].status != Status.None) revert AlreadyDeposited();
        if (invoiceNft.ownerOf(tokenId) != msg.sender) revert NotOwner();

        (,, uint64 riskScore, uint128 faceValue, uint64 dueDate,) = invoiceNft.assets(tokenId);
        if (faceValue == 0) revert ZeroAmount();

        uint256 adjusted = _adjust(faceValue, riskScore);
        uint256 buffer = (adjusted * bufferBps) / 10_000;
        uint256 credit = adjusted - buffer;
        if (credit == 0) revert ZeroCredit();

        shares = _sharesForCredit(credit);

        positions[tokenId] = Position({
            depositor: msg.sender,
            faceValue: faceValue,
            adjustedValue: uint128(adjusted),
            creditedValue: uint128(credit),
            bufferedValue: uint128(buffer),
            riskScore: riskScore,
            dueDate: dueDate,
            status: Status.Active
        });
        depositedIds.push(tokenId);

        poolValue += credit;
        bufferValue += buffer;

        IERC721(address(invoiceNft)).transferFrom(msg.sender, address(this), tokenId);
        _mint(msg.sender, shares);

        emit Deposited(tokenId, msg.sender, faceValue, adjusted, credit, buffer, shares);
    }

    // ─── Redeem ─────────────────────────────────────────────────────────────

    /// @notice Burn `shares` of vINV and receive USDC at the current NAV.
    /// @dev Only payable to the extent mocked repayments have filled `cash`.
    ///      Pre-maturity holders who need exit sell vINV on the DEX instead.
    /// @param shares vINV to burn.
    /// @return usdcOut USDC sent to `msg.sender`.
    function redeem(uint256 shares) external nonReentrant returns (uint256 usdcOut) {
        if (shares == 0) revert ZeroAmount();
        usdcOut = previewRedeem(shares);
        if (usdcOut == 0) revert ZeroAmount();
        if (cash < usdcOut) revert InsufficientCash();

        poolValue -= usdcOut;
        cash -= usdcOut;

        _burn(msg.sender, shares);
        usdc.safeTransfer(msg.sender, usdcOut);

        emit Redeemed(msg.sender, shares, usdcOut);
    }

    // ─── Oracle / admin (mocked payment rails) ──────────────────────────────

    /// @notice Record that an invoice paid. Pulls `amount` USDC from the caller.
    /// @dev Demo stand-in for a repayment oracle / servicer. Do not treat this
    ///      as a real collections rail. Releases this invoice's buffer into NAV
    ///      (it no longer needs first-loss cover). Any USDC above the
    ///      risk-adjusted book is surplus and lifts NAV for remaining holders.
    /// @param tokenId Deposited invoice.
    /// @param amount  USDC (6-dec) pulled from `msg.sender`.
    function markRepaid(uint256 tokenId, uint256 amount) external onlyOwner nonReentrant {
        Position storage pos = positions[tokenId];
        if (pos.status != Status.Active) revert NotActive();
        if (amount == 0) revert ZeroAmount();

        usdc.safeTransferFrom(msg.sender, address(this), amount);
        cash += amount;

        uint256 buf = pos.bufferedValue;
        uint256 surplus;
        if (amount >= pos.adjustedValue) {
            // Full recovery vs the risk-adjusted book: release buffer, book surplus.
            if (buf > 0) {
                bufferValue -= buf;
                poolValue += buf;
            }
            surplus = amount - pos.adjustedValue;
            if (surplus > 0) poolValue += surplus;
        } else {
            // Partial pay. This invoice's own buffer eats the shortfall first.
            uint256 shortfall = pos.adjustedValue - amount;
            uint256 absorbed = buf < shortfall ? buf : shortfall;
            bufferValue -= absorbed;
            uint256 leftoverBuf = buf - absorbed;
            if (leftoverBuf > 0) poolValue += leftoverBuf;
            uint256 rest = shortfall - absorbed;
            if (rest > 0) {
                uint256 hit = rest > poolValue ? poolValue : rest;
                poolValue -= hit;
            }
        }

        pos.status = Status.Repaid;
        pos.bufferedValue = 0;

        emit Repaid(tokenId, amount, buf, surplus);
    }

    /// @notice Flag an invoice as unpaid. Buffer recapitalises NAV before holders take the loss.
    /// @dev Demo default switch — flip this in a walkthrough to show "AI was wrong".
    ///      Sequence: strip this invoice's book, then spend *shared* remaining
    ///      buffer to restore as much of `creditedValue` as possible, then
    ///      write the rest off `poolValue`.
    /// @param tokenId Deposited invoice still marked Active.
    function markDefaulted(uint256 tokenId) external onlyOwner nonReentrant {
        Position storage pos = positions[tokenId];
        if (pos.status != Status.Active) revert NotActive();

        uint256 credited = pos.creditedValue;
        uint256 ownBuf = pos.bufferedValue;

        // Take the invoice off the books.
        bufferValue -= ownBuf;
        poolValue -= credited;

        // Shared buffer (other invoices' reserves) makes holders whole first.
        uint256 rescue = bufferValue < credited ? bufferValue : credited;
        bufferValue -= rescue;
        poolValue += rescue;

        pos.status = Status.Defaulted;
        pos.bufferedValue = 0;

        emit Defaulted(tokenId, rescue, credited - rescue);
    }

    /// @notice Update the first-loss skim for *future* deposits. Live positions are unchanged.
    function setBufferBps(uint16 bufferBps_) external onlyOwner {
        if (bufferBps_ > MAX_BUFFER_BPS) revert InvalidBuffer();
        emit BufferBpsUpdated(bufferBps, bufferBps_);
        bufferBps = bufferBps_;
    }

    // ─── ERC-721 receiver ───────────────────────────────────────────────────

    /// @inheritdoc IERC721Receiver
    /// @dev Only the configured InvoiceNFT may land here (safeTransfer path).
    function onERC721Received(address, address, uint256, bytes calldata)
        external
        view
        override
        returns (bytes4)
    {
        if (msg.sender != address(invoiceNft)) revert UnknownNft();
        return this.onERC721Received.selector;
    }

    // ─── Internals ──────────────────────────────────────────────────────────

    /// @dev Haircut face value by `riskScore * 50` bps. Score 0 keeps par; 100 keeps half.
    function _adjust(uint256 faceValue, uint64 riskScore) internal pure returns (uint256) {
        uint256 haircutBps = uint256(riskScore) * RISK_HAIRCUT_PER_POINT_BPS;
        if (haircutBps > 10_000) haircutBps = 10_000;
        return (faceValue * (10_000 - haircutBps)) / 10_000;
    }

    /// @dev First deposit is 1 share per 1 unit of credit. Later deposits stay pro-rata.
    function _sharesForCredit(uint256 credit) internal view returns (uint256) {
        uint256 supply = totalSupply();
        if (supply == 0 || poolValue == 0) return credit;
        return (credit * supply) / poolValue;
    }
}
