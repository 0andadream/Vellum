// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {InvoiceNFT} from "../src/InvoiceNFT.sol";
import {Marketplace} from "../src/Marketplace.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

contract MarketplaceTest is Test {
    InvoiceNFT internal nft;
    Marketplace internal market;
    MockUSDC internal usdc;

    uint256 internal verifierPk = 0xA11CE;
    address internal verifier;
    address internal seller;
    address internal buyer;

    bytes32 internal constant TYPEHASH = keccak256(
        "MintAuthorization(address to,string tokenURI,bytes32 docHash,bytes32 verificationHash,uint256 riskScore,uint256 faceValue,uint256 dueDate,uint256 deadline,uint256 nonce)"
    );

    function setUp() public {
        verifier = vm.addr(verifierPk);
        seller = makeAddr("seller");
        buyer = makeAddr("buyer");
        nft = new InvoiceNFT(verifier, address(this));
        usdc = new MockUSDC();
        market = new Marketplace(address(usdc), address(this));
        usdc.mint(buyer, 1_000_000e6);
    }

    function _mintTo(address to, uint256 nonce) internal returns (uint256 id) {
        bytes32 doc = keccak256(abi.encode(to, nonce));
        bytes32 ver = keccak256(abi.encode("ver", nonce));
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 structHash = keccak256(
            abi.encode(TYPEHASH, to, keccak256(bytes("ipfs://m")), doc, ver, uint256(15), uint256(10_000e6), uint256(99), deadline, nonce)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", nft.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(verifierPk, digest);
        id = nft.mintWithAuth(to, "ipfs://m", doc, ver, 15, 10_000e6, 99, deadline, abi.encodePacked(r, s, v));
    }

    function testListBuy() public {
        uint256 id = _mintTo(seller, 0);
        vm.startPrank(seller);
        nft.approve(address(market), id);
        uint256 listingId = market.list(address(nft), id, 20_000e6);
        vm.stopPrank();

        assertEq(nft.ownerOf(id), address(market));

        vm.startPrank(buyer);
        usdc.approve(address(market), 20_000e6);
        market.buy(listingId);
        vm.stopPrank();

        assertEq(nft.ownerOf(id), buyer);
        assertEq(usdc.balanceOf(seller), 20_000e6);
        (,,,, bool active) = market.listings(listingId);
        assertFalse(active);
    }

    function testCancelReturnsNft() public {
        uint256 id = _mintTo(seller, 0);
        vm.startPrank(seller);
        nft.approve(address(market), id);
        uint256 listingId = market.list(address(nft), id, 1e6);
        market.cancel(listingId);
        vm.stopPrank();
        assertEq(nft.ownerOf(id), seller);
    }

    function testCannotBuyCancelled() public {
        uint256 id = _mintTo(seller, 0);
        vm.startPrank(seller);
        nft.approve(address(market), id);
        uint256 listingId = market.list(address(nft), id, 1e6);
        market.cancel(listingId);
        vm.stopPrank();

        vm.startPrank(buyer);
        usdc.approve(address(market), 1e6);
        vm.expectRevert(Marketplace.NotActive.selector);
        market.buy(listingId);
        vm.stopPrank();
    }
}
