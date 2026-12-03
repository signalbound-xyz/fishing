// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {TrophyRooms, IFishOwners} from "../src/TrophyRooms.sol";

/// @notice The Trophy Rooms (src/TrophyRooms.sol): where anglers keep the fish they saved, the design of their
///         room and whether it is public. A contract of its own: the game does not know it, it has no owner and
///         nothing to configure, so deploying it is the whole of it. See web/TROPHY_ROOM.md.
///
///           deploy: for the fish collection of deployments/<chainId>.json. Writes `trophyRooms` to that file;
///              the page finds it after `pnpm sync` in web/.
///                forge script script/TrophyRooms.s.sol --sig "deploy()" --rpc-url <rpc> --broadcast --private-key <anyone>
///           status: prints the contract and the room of ANGLER; sends nothing.
///                ANGLER=0x… forge script script/TrophyRooms.s.sol --sig "status()" --rpc-url <rpc>
///
///         A second deployment starts every room from nothing: the rooms live in the contract. The first one is
///         the one to keep.
contract TrophyRoomsScript is Script {
    function _path() internal view returns (string memory) {
        return string.concat(vm.projectRoot(), "/../deployments/", vm.toString(block.chainid), ".json");
    }

    function deploy() external returns (TrophyRooms rooms) {
        string memory file = vm.readFile(_path());
        require(!vm.keyExistsJson(file, ".trophyRooms"), "deployments file already has trophyRooms: a new one would start every room from nothing");
        address fish = vm.parseJsonAddress(file, ".fish");
        require(fish.code.length > 0, "the fish collection of the deployments file is not on this chain");

        vm.startBroadcast();
        rooms = new TrophyRooms(IFishOwners(fish));
        vm.stopBroadcast();

        // every address already in the file is kept; only the new one is added
        string memory k = "deployment";
        vm.serializeJson(k, file);
        vm.writeJson(vm.serializeAddress(k, "trophyRooms", address(rooms)), _path());

        console2.log("trophy rooms        ", address(rooms));
        console2.log("fish collection     ", fish);
        console2.log("fish per room       ", rooms.MAX_SAVED());
        console2.log("code size           ", address(rooms).code.length);
        console2.log("next: `pnpm sync` in web/, then publish the page");
    }

    function status() external view {
        string memory file = vm.readFile(_path());
        require(vm.keyExistsJson(file, ".trophyRooms"), "deployments file has no trophyRooms: run deploy() first");
        TrophyRooms rooms = TrophyRooms(vm.parseJsonAddress(file, ".trophyRooms"));
        console2.log("trophy rooms        ", address(rooms));
        console2.log("fish collection     ", address(rooms.fish()));
        console2.log("fish per room       ", rooms.MAX_SAVED());
        address angler = vm.envOr("ANGLER", address(0));
        if (angler == address(0)) return;
        (bool published, uint8 design, uint40 updatedAt, uint256[] memory ids, bool[] memory held) = rooms.roomOf(angler);
        uint256 shown;
        for (uint256 i; i < ids.length; i++) {
            if (held[i]) shown++;
        }
        console2.log("angler              ", angler);
        console2.log("published           ", published);
        console2.log("design              ", design);
        console2.log("saved / still held  ", ids.length, shown);
        console2.log("last changed        ", updatedAt);
    }
}
