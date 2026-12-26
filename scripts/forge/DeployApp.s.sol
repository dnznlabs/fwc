// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {App} from "../../src/App.sol";

/// forge script scripts/forge/DeployApp.s.sol --rpc-url $RPC --broadcast
/// env: OWNER (required, no default), APP_VERSION (default v0.1)
contract DeployApp is Script {
    function run() external {
        // Required rather than defaulted. `vm.envOr("OWNER", msg.sender)` is read here, before
        // `vm.startBroadcast()`, so it resolves to Foundry's DEFAULT_SENDER and not to the
        // broadcaster: an unset OWNER handed the contract to an address nobody holds. A missing
        // value now fails before any transaction. `mk/10-forge.mk` defaults it to SENDER so
        // `make deploy` keeps working on a dev chain.
        address owner = vm.envAddress("OWNER");
        // Anvil's first two accounts own `App` on a dev chain and nowhere else: their keys are
        // public, so on any other chain that owner is whoever gets there first.
        bool dev = block.chainid == 31337 || block.chainid == 31338;
        require(
            dev
                || (owner != 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
                    && owner != 0x70997970C51812dc3A010C7d01b50e0d17dc79C8),
            "DeployApp: OWNER is an anvil dev account, and this is not a dev chain"
        );
        string memory ver = vm.envOr("APP_VERSION", string("v0.1"));

        vm.startBroadcast();
        App app = new App(owner, ver);
        vm.stopBroadcast();

        console.log("App", address(app));
    }
}
