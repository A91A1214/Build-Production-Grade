require("@nomicfoundation/hardhat-chai-matchers");
const { expect } = require("chai");

const { ethers, upgrades } = require("hardhat");

async function main() {
    const proxyAddress = "REPLACE_WITH_PROXY_ADDRESS";
    if (proxyAddress === "REPLACE_WITH_PROXY_ADDRESS") {
        console.error("Please set the proxyAddress.");
        return;
    }

    const TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");

    // V3 doesn't have a reinitializer that MUST be called, but we might want to set withdrawalDelay?
    // The requirement says "function setWithdrawalDelay...".
    // It doesn't strictly say we must initialize it during upgrade, but good practice if we wanted to.
    // However, V3 doesn't have a `reinitializer` function in my implementation (I didn't add one).
    // So we just upgrade. Configuration can be done post-upgrade.

    const vaultV3 = await upgrades.upgradeProxy(proxyAddress, TokenVaultV3, {
        kind: "uups"
    });

    await vaultV3.waitForDeployment();
    console.log("TokenVault upgraded to V3");
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
