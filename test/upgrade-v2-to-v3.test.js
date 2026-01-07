require("@nomicfoundation/hardhat-chai-matchers");

const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("TokenVault Upgrade V2 to V3", function () {
    let TokenVaultV1, TokenVaultV2, TokenVaultV3, vault, token, owner, addr1;
    const depositFee = 500;
    const yieldRate = 1000;

    beforeEach(async function () {
        [owner, addr1] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        token = await MockERC20.deploy("Test Token", "TST");
        await token.waitForDeployment();

        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");

        vault = await upgrades.deployProxy(TokenVaultV1, [await token.getAddress(), owner.address, depositFee], {
            kind: 'uups',
            initializer: 'initialize',
        });

        vault = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV2, {
            kind: 'uups',
            call: { fn: 'initializeV2', args: [yieldRate] }
        });

        await token.mint(addr1.address, ethers.parseEther("1000"));
        await token.connect(addr1).approve(await vault.getAddress(), ethers.MaxUint256);
        await vault.connect(addr1).deposit(ethers.parseEther("100"));
    });

    it("should preserve all V2 state after upgrade", async function () {
        const balanceBefore = await vault.balanceOf(addr1.address);
        const yieldRateBefore = await vault.yieldRate();

        const vaultV3 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3, {
            kind: 'uups'
        });

        expect(await vaultV3.balanceOf(addr1.address)).to.equal(balanceBefore);
        expect(await vaultV3.yieldRate()).to.equal(yieldRateBefore);
    });

    it("should allow setting withdrawal delay", async function () {
        const vaultV3 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3, {
            kind: 'uups'
        });

        await vaultV3.setWithdrawalDelay(3600); // 1 hour
        expect(await vaultV3.withdrawalDelay()).to.equal(3600);
    });

    it("should handle withdrawal requests correctly", async function () {
        const vaultV3 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3, {
            kind: 'uups'
        });
        await vaultV3.setWithdrawalDelay(3600);

        const amount = ethers.parseEther("10");
        await vaultV3.connect(addr1).requestWithdrawal(amount);

        const req = await vaultV3.getWithdrawalRequest(addr1.address);
        expect(req.amount).to.equal(amount);
    });

    it("should enforce withdrawal delay", async function () {
        const vaultV3 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3, {
            kind: 'uups'
        });
        await vaultV3.setWithdrawalDelay(3600);

        const amount = ethers.parseEther("10");
        await vaultV3.connect(addr1).requestWithdrawal(amount);

        await expect(vaultV3.connect(addr1).executeWithdrawal()).to.be.revertedWith("Withdrawal delay not met");
    });

    it("should allow emergency withdrawals", async function () {
        const vaultV3 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3, {
            kind: 'uups'
        });

        const balance = await vaultV3.balanceOf(addr1.address);
        // Should bypass delay and withdraw all
        await vaultV3.connect(addr1).emergencyWithdraw();

        expect(await vaultV3.balanceOf(addr1.address)).to.equal(0);
    });

    it("should prevent premature withdrawal execution", async function () {
        // Duplicate of enforce delay test, which is fine
        const vaultV3 = await upgrades.upgradeProxy(await vault.getAddress(), TokenVaultV3, {
            kind: 'uups'
        });
        await vaultV3.setWithdrawalDelay(3600);

        await vaultV3.connect(addr1).requestWithdrawal(ethers.parseEther("10"));
        await expect(vaultV3.connect(addr1).executeWithdrawal()).to.be.revertedWith("Withdrawal delay not met");
    });
});
