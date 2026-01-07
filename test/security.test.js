require("@nomicfoundation/hardhat-chai-matchers");

const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Security Tests", function () {
    let TokenVaultV1;

    before(async function () {
        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
    });

    it("should prevent direct initialization of implementation contracts", async function () {
        // To test this we deploy the implementation directly and try to initialize it.
        // Hardhat Upgrades validateImplementation might help, but let's do it manually.

        const implementation = await TokenVaultV1.deploy();
        await implementation.waitForDeployment();

        // Try to call initialize
        const [owner] = await ethers.getSigners();
        // Assuming we can get a mock token address
        const mockToken = "0x0000000000000000000000000000000000000001";

        await expect(implementation.initialize(mockToken, owner.address, 500))
            .to.be.revertedWith("Initializable: contract is already initialized");
    });

    it("should prevent unauthorized upgrades", async function () {
        const [owner, attacker] = await ethers.getSigners();
        const MockERC20 = await ethers.getContractFactory("MockERC20");
        const token = await MockERC20.deploy("Test", "TST");

        const vault = await upgrades.deployProxy(TokenVaultV1, [await token.getAddress(), owner.address, 500], {
            kind: 'uups'
        });

        const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        const v2Impl = await TokenVaultV2.deploy();
        await v2Impl.waitForDeployment();

        // Attacker tries to upgrade
        // Direct call to upgradeToAndCall is on the proxy, protected by _authorizeUpgrade
        await expect(vault.connect(attacker).upgradeToAndCall(await v2Impl.getAddress(), "0x"))
            .to.be.reverted; // AccessControl error
    });

    // Storage layout tests usually require analyzing the build info, 
    // but Hardhat Upgrades plugin does this automatically during upgradeProxy.
    // We can write a test that forces an upgrade to a bad layout if we had one,
    // but here we just assert standard behaviors.
});
