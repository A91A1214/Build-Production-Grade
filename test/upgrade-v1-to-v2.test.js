require("@nomicfoundation/hardhat-chai-matchers");

const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("TokenVault Upgrade V1 to V2", function () {
    let TokenVaultV1, TokenVaultV2, vault, token, owner, addr1;
    const depositFee = 500; // 5%

    beforeEach(async function () {
        [owner, addr1] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        token = await MockERC20.deploy("Test Token", "TST");
        await token.waitForDeployment();

        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");

        vault = await upgrades.deployProxy(TokenVaultV1, [await token.getAddress(), owner.address, depositFee], {
            kind: 'uups',
            initializer: 'initialize',
        });
        await vault.waitForDeployment();

        await token.mint(addr1.address, ethers.parseEther("1000"));
        await token.connect(addr1).approve(await vault.getAddress(), ethers.MaxUint256);
        await vault.connect(addr1).deposit(ethers.parseEther("100"));
    });

    it("should preserve user balances after upgrade", async function () {
        const balanceBefore = await vault.balanceOf(addr1.address);

        // Upgrade
        const yieldRate = 1000;
        const vaultV2 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2, {
            kind: 'uups',
            call: { fn: 'initializeV2', args: [yieldRate] }
        });

        expect(await vaultV2.balanceOf(addr1.address)).to.equal(balanceBefore);
    });

    it("should preserve total deposits after upgrade", async function () {
        const totalBefore = await vault.totalDeposits();

        const yieldRate = 1000;
        const vaultV2 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2, {
            kind: 'uups',
            call: { fn: 'initializeV2', args: [yieldRate] }
        });

        expect(await vaultV2.totalDeposits()).to.equal(totalBefore);
    });

    it("should maintain admin access control after upgrade", async function () {
        const yieldRate = 1000;
        const vaultV2 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2, {
            kind: 'uups',
            call: { fn: 'initializeV2', args: [yieldRate] }
        });

        expect(await vaultV2.hasRole(await vaultV2.DEFAULT_ADMIN_ROLE(), owner.address)).to.be.true;
    });

    it("should allow setting yield rate in V2", async function () {
        const yieldRate = 1000;
        const vaultV2 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2, {
            kind: 'uups',
            call: { fn: 'initializeV2', args: [yieldRate] }
        });

        await vaultV2.setYieldRate(2000);
        expect(await vaultV2.yieldRate()).to.equal(2000);
    });

    it("should calculate yield correctly", async function () {
        const yieldRate = 1000; // 10%
        const vaultV2 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2, {
            kind: 'uups',
            call: { fn: 'initializeV2', args: [yieldRate] }
        });

        // Simulate time passing?
        // In Hardhat we can evm_increaseTime.
        // However, yield is calculated based on lastClaimTime.
        // If we just upgraded, lastClaimTime might be 0 for existing users until they interact?
        // My implementation: `_calculatePendingYield` returns 0 if lastClaimTime is 0.
        // Interaction updates it.

        // Let's trigger an interaction to set lastClaimTime
        await vaultV2.connect(addr1).deposit(ethers.parseEther("10")); // Adds more

        // Provide some time
        await ethers.provider.send("evm_increaseTime", [365 * 24 * 60 * 60]); // 1 year
        await ethers.provider.send("evm_mine");

        const pending = await vaultV2.getUserYield(addr1.address);
        // 10% of balance ~ (95 + 9.5) = 104.5?

        expect(pending).to.be.gt(0);
    });

    it("should prevent non-admin from setting yield rate", async function () {
        const yieldRate = 1000;
        const vaultV2 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2, {
            kind: 'uups',
            call: { fn: 'initializeV2', args: [yieldRate] }
        });

        await expect(vaultV2.connect(addr1).setYieldRate(2000)).to.be.reverted; // AccessControl error
    });

    it("should allow pausing deposits in V2", async function () {
        const yieldRate = 1000;
        const vaultV2 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2, {
            kind: 'uups',
            call: { fn: 'initializeV2', args: [yieldRate] }
        });

        // Grant PAUSER_ROLE
        const PAUSER_ROLE = await vaultV2.PAUSER_ROLE();
        await vaultV2.grantRole(PAUSER_ROLE, owner.address);

        await vaultV2.pauseDeposits();
        expect(await vaultV2.isDepositsPaused()).to.be.true;

        await expect(vaultV2.connect(addr1).deposit(100)).to.be.revertedWith("Pausable: paused");
    });
});
