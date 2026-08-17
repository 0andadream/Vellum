// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {InvoiceNFT} from "../src/InvoiceNFT.sol";
import {VellumPool} from "../src/VellumPool.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

contract VellumPoolTest is Test {
    InvoiceNFT internal nft;
    VellumPool internal pool;
    MockUSDC internal usdc;

    uint256 internal verifierPk = 0xA11CE;
    address internal verifier;
    address internal alice;
    address internal bob;

    bytes32 internal constant TYPEHASH = keccak256(
        "MintAuthorization(address to,string tokenURI,bytes32 docHash,bytes32 verificationHash,uint256 riskScore,uint256 faceValue,uint256 dueDate,uint256 deadline,uint256 nonce)"
    );

    function setUp() public {
        verifier = vm.addr(verifierPk);
        alice = makeAddr("alice");
        bob = makeAddr("bob");
        nft = new InvoiceNFT(verifier, address(this));
        usdc = new MockUSDC();
        pool = new VellumPool(address(nft), address(usdc), address(this), 500);
        usdc.mint(address(this), 10_000_000e6);
        usdc.mint(alice, 1_000_000e6);
        usdc.mint(bob, 1_000_000e6);
    }

    function _mint(address to, uint256 nonce, uint256 risk, uint256 face) internal returns (uint256 id) {
        bytes32 doc = keccak256(abi.encode(to, nonce, "doc"));
        bytes32 ver = keccak256(abi.encode(to, nonce, "ver"));
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 structHash = keccak256(
            abi.encode(
                TYPEHASH, to, keccak256(bytes("ipfs://m")), doc, ver, risk, face, uint256(99), deadline, nonce
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", nft.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(verifierPk, digest);
        id = nft.mintWithAuth(to, "ipfs://m", doc, ver, risk, face, 99, deadline, abi.encodePacked(r, s, v));
    }

    function _deposit(address who, uint256 tokenId) internal returns (uint256 shares) {
        vm.startPrank(who);
        nft.approve(address(pool), tokenId);
        shares = pool.deposit(tokenId);
        vm.stopPrank();
    }

    function testDepositMintsRiskAdjustedSharesMinusBuffer() public {
        // face 10_000e6, risk 20 → haircut 10% → adjusted 9_000e6
        // buffer 5% → 450e6, credit 8_550e6, first deposit 1:1
        uint256 id = _mint(alice, 0, 20, 10_000e6);
        uint256 shares = _deposit(alice, id);

        assertEq(shares, 8_550e6);
        assertEq(pool.balanceOf(alice), 8_550e6);
        assertEq(pool.poolValue(), 8_550e6);
        assertEq(pool.bufferValue(), 450e6);
        assertEq(nft.ownerOf(id), address(pool));
        (,,,,,,, VellumPool.Status st) = pool.positions(id);
        assertEq(uint256(st), uint256(VellumPool.Status.Active));
    }

    function testSecondDepositIsProRata() public {
        uint256 a = _mint(alice, 0, 0, 10_000e6); // adj 10k, buf 500, credit 9500
        _deposit(alice, a);
        uint256 b = _mint(bob, 0, 0, 10_000e6);
        uint256 bobShares = _deposit(bob, b);
        assertEq(bobShares, 9_500e6);
        assertEq(pool.totalSupply(), 19_000e6);
        assertEq(pool.poolValue(), 19_000e6);
        assertEq(pool.bufferValue(), 1_000e6);
    }

    function testRepayReleasesBufferAndPaysRedeem() public {
        uint256 id = _mint(alice, 0, 0, 10_000e6);
        _deposit(alice, id);

        usdc.approve(address(pool), 10_000e6);
        pool.markRepaid(id, 10_000e6);

        assertEq(pool.cash(), 10_000e6);
        // buffer 500 released into NAV
        assertEq(pool.bufferValue(), 0);
        assertEq(pool.poolValue(), 10_000e6);

        uint256 aliceShares = pool.balanceOf(alice);
        vm.prank(alice);
        uint256 out = pool.redeem(aliceShares);
        assertEq(out, 10_000e6);
        assertEq(pool.totalSupply(), 0);
        assertEq(usdc.balanceOf(alice), 1_000_000e6 + 10_000e6);
    }

    function testDefaultEatsBufferBeforeNav() public {
        // Two equal par invoices. Default one. Shared buffer should cover part of the loss.
        uint256 a = _mint(alice, 0, 0, 10_000e6);
        uint256 b = _mint(bob, 0, 0, 10_000e6);
        _deposit(alice, a);
        _deposit(bob, b);
        // each: credit 9500, buf 500. pool=19000, buf=1000
        pool.markDefaulted(a);
        // strip a: buf 1000-500=500, pool 19000-9500=9500
        // rescue min(500, 9500)=500 → buf 0, pool 10000
        assertEq(pool.bufferValue(), 0);
        assertEq(pool.poolValue(), 10_000e6);
        (,,,,,,, VellumPool.Status st) = pool.positions(a);
        assertEq(uint256(st), uint256(VellumPool.Status.Defaulted));
    }

    function testCannotDepositTwice() public {
        uint256 id = _mint(alice, 0, 0, 1_000e6);
        _deposit(alice, id);
        vm.expectRevert(VellumPool.AlreadyDeposited.selector);
        vm.prank(alice);
        pool.deposit(id);
    }

    function testCannotDepositOthersNft() public {
        uint256 id = _mint(alice, 0, 0, 1_000e6);
        vm.prank(bob);
        vm.expectRevert(VellumPool.NotOwner.selector);
        pool.deposit(id);
    }

    function testRedeemBeforeCashReverts() public {
        uint256 id = _mint(alice, 0, 0, 1_000e6);
        _deposit(alice, id);
        vm.prank(alice);
        vm.expectRevert(VellumPool.InsufficientCash.selector);
        pool.redeem(100e6);
    }

    function testVinvIsUnrestrictedErc20() public {
        uint256 id = _mint(alice, 0, 0, 10_000e6);
        _deposit(alice, id);
        vm.prank(alice);
        pool.transfer(bob, 100e6);
        assertEq(pool.balanceOf(bob), 100e6);
    }

    function testSetBufferBpsCap() public {
        pool.setBufferBps(1_000);
        assertEq(pool.bufferBps(), 1_000);
        vm.expectRevert(VellumPool.InvalidBuffer.selector);
        pool.setBufferBps(1_001);
    }

    function testQuoteMatchesDeposit() public {
        uint256 id = _mint(alice, 0, 40, 20_000e6); // haircut 20% → 16_000, buf 800, credit 15_200
        (uint256 shares, uint256 credit, uint256 buffer) = pool.previewDeposit(id);
        assertEq(buffer, 800e6);
        assertEq(credit, 15_200e6);
        assertEq(shares, 15_200e6);
        assertEq(_deposit(alice, id), shares);
    }
}
