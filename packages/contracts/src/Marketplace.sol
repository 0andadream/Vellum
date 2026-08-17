// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title Vellum Marketplace
/// @notice Single-sided escrow: NFT is held by this contract while listed.
///         Buyer pays native USDC; seller receives USDC; NFT transfers to buyer.
contract Marketplace is ReentrancyGuard, Ownable {
    using SafeERC20 for IERC20;

    struct Listing {
        address seller;
        address nft;
        uint256 tokenId;
        uint256 price;
        bool active;
    }

    IERC20 public immutable usdc;
    uint256 public nextListingId = 1;
    mapping(uint256 => Listing) public listings;
    /// @dev keccak256(nft, tokenId) => listingId (0 if none active)
    mapping(bytes32 => uint256) public activeListingOf;

    event Listed(
        uint256 indexed listingId, address indexed seller, address indexed nft, uint256 tokenId, uint256 price
    );
    event Cancelled(uint256 indexed listingId);
    event Sold(
        uint256 indexed listingId, address indexed buyer, address indexed seller, uint256 price
    );

    error NotOwner();
    error InvalidPrice();
    error NotActive();
    error NotSeller();
    error AlreadyListed();
    error ZeroAddress();

    constructor(address usdc_, address initialOwner) Ownable(initialOwner) {
        if (usdc_ == address(0) || initialOwner == address(0)) revert ZeroAddress();
        usdc = IERC20(usdc_);
    }

    function list(address nft, uint256 tokenId, uint256 price) external nonReentrant returns (uint256 listingId) {
        if (nft == address(0)) revert ZeroAddress();
        if (price == 0) revert InvalidPrice();
        if (IERC721(nft).ownerOf(tokenId) != msg.sender) revert NotOwner();

        bytes32 key = _key(nft, tokenId);
        if (activeListingOf[key] != 0) revert AlreadyListed();

        listingId = nextListingId++;
        listings[listingId] = Listing({
            seller: msg.sender,
            nft: nft,
            tokenId: tokenId,
            price: price,
            active: true
        });
        activeListingOf[key] = listingId;

        IERC721(nft).transferFrom(msg.sender, address(this), tokenId);
        emit Listed(listingId, msg.sender, nft, tokenId, price);
    }

    function cancel(uint256 listingId) external nonReentrant {
        Listing storage L = listings[listingId];
        if (!L.active) revert NotActive();
        if (L.seller != msg.sender) revert NotSeller();

        L.active = false;
        activeListingOf[_key(L.nft, L.tokenId)] = 0;

        IERC721(L.nft).transferFrom(address(this), L.seller, L.tokenId);
        emit Cancelled(listingId);
    }

    function buy(uint256 listingId) external nonReentrant {
        Listing storage L = listings[listingId];
        if (!L.active) revert NotActive();

        address seller = L.seller;
        address nft = L.nft;
        uint256 tokenId = L.tokenId;
        uint256 price = L.price;

        L.active = false;
        activeListingOf[_key(nft, tokenId)] = 0;

        usdc.safeTransferFrom(msg.sender, seller, price);
        IERC721(nft).transferFrom(address(this), msg.sender, tokenId);

        emit Sold(listingId, msg.sender, seller, price);
    }

    function _key(address nft, uint256 tokenId) internal pure returns (bytes32) {
        return keccak256(abi.encode(nft, tokenId));
    }
}
