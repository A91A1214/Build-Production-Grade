require("@nomicfoundation/hardhat-chai-matchers");
const { expect } = require("chai");

const { ethers, upgrades } = require("hardhat");

async function main() {
    const [deployer] = await ethers.getSigners();
    console.log("Deploying contracts with the account:", deployer.address);

    // Deploy Mock Token first
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const token = await MockERC20.deploy("Test Token", "TST");
    await token.waitForDeployment();
    console.log("MockToken deployed to:", await token.getAddress());

    // Deploy TokenVaultV1
    const TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
    const depositFee = 500; // 5%

    // initialize(address _token, address _admin, uint256 _depositFee)
    const vault = await upgrades.deployProxy(TokenVaultV1, [await token.getAddress(), deployer.address, depositFee], {
        kind: "uups",
        initializer: "initialize",
    });

    await vault.waitForDeployment();
    console.log("TokenVaultV1 deployed to:", await vault.getAddress());
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
