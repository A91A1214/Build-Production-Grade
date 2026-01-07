require("@nomicfoundation/hardhat-chai-matchers");
const { expect } = require("chai");

const { ethers, upgrades } = require("hardhat");

async function main() {
    const proxyAddress = "REPLACE_WITH_PROXY_ADDRESS"; // In a real flow, this would be passed or read from a file.
    if (proxyAddress === "REPLACE_WITH_PROXY_ADDRESS") {
        console.error("Please set the proxyAddress in the script or pass it as an argument.");
        return;
    }

    const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");

    // initializeV2(uint256 _yieldRate)
    // We use deployProxy for the first one, but upgradeProxy for upgrades.
    // Note: reinitializer is called via 'call' option in upgradeProxy usually? 
    // Or we just upgrade and then call it?
    // OpenZeppelin Upgrades plugin `upgradeProxy` supports `call`.

    const yieldRate = 1000; // 10%

    const vaultV2 = await upgrades.upgradeProxy(proxyAddress, TokenVaultV2, {
        kind: "uups",
        call: { fn: "initializeV2", args: [yieldRate] }
    });

    await vaultV2.waitForDeployment();
    console.log("TokenVault upgraded to V2");
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
