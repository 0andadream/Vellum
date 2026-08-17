// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {InvoiceNFT} from "../src/InvoiceNFT.sol";
import {Marketplace} from "../src/Marketplace.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

contract Deploy is Script {
    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address verifier = vm.envAddress("VERIFIER_ADDRESS");
        address existingUsdc = vm.envOr("USDC_ADDRESS", address(0));

        vm.startBroadcast(pk);
        address deployer = vm.addr(pk);

        address usdc = existingUsdc;
        if (usdc == address(0)) {
            MockUSDC mock = new MockUSDC();
            mock.mint(deployer, 1_000_000 * 10 ** 6);
            usdc = address(mock);
            console.log("MockUSDC", usdc);
        } else {
            console.log("Using existing USDC", usdc);
        }

        InvoiceNFT nft = new InvoiceNFT(verifier, deployer);
        Marketplace market = new Marketplace(usdc, deployer);

        vm.stopBroadcast();

        console.log("InvoiceNFT", address(nft));
        console.log("Marketplace", address(market));
        console.log("USDC", usdc);
        console.log("Verifier", verifier);
        console.log("Deployer", deployer);
    }
}
