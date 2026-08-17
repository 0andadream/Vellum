// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice 6-decimal USDC stand-in for X Layer testnet / Anvil demos.
///         Do not deploy to mainnet — use Circle native USDC there.
contract MockUSDC is ERC20 {
    constructor() ERC20("USD Coin", "USDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    /// @notice 100,000 USDC faucet for demo wallets.
    function faucet() external {
        _mint(msg.sender, 100_000 * 10 ** 6);
    }
}
