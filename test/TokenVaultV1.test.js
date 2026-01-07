require("@nomicfoundation/hardhat-chai-matchers");

const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("TokenVaultV1", function () {
    let TokenVaultV1, vault, token, owner, addr1, addr2;
    const depositFee = 500; // 5%

    beforeEach(async function () {
        [owner, addr1, addr2] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        token = await MockERC20.deploy("Test Token", "TST");
        await token.waitForDeployment(); // Ethers v6

        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
        // Deploy proxy
        vault = await upgrades.deployProxy(TokenVaultV1, [await token.getAddress(), owner.address, depositFee], {
            kind: 'uups',
            initializer: 'initialize',
        });
        await vault.waitForDeployment();

        // Mint tokens to users
        await token.mint(addr1.address, ethers.parseEther("1000"));
        await token.mint(addr2.address, ethers.parseEther("1000"));

        // Approve vault
        await token.connect(addr1).approve(await vault.getAddress(), ethers.MaxUint256);
        await token.connect(addr2).approve(await vault.getAddress(), ethers.MaxUint256);
    });

    it("should initialize with correct parameters", async function () {
        expect(await vault.depositFee()).to.equal(depositFee);
        expect(await vault.token()).to.equal(await token.getAddress());
        expect(await vault.hasRole(await vault.DEFAULT_ADMIN_ROLE(), owner.address)).to.be.true;
    });

    it("should allow deposits and update balances", async function () {
        const amount = ethers.parseEther("100");
        await vault.connect(addr1).deposit(amount);

        const fee = (amount * BigInt(depositFee)) / 10000n;
        const amountAfterFee = amount - fee;

        expect(await vault.balanceOf(addr1.address)).to.equal(amountAfterFee);
    });

    it("should deduct deposit fee correctly", async function () {
        const amount = ethers.parseEther("100");
        await vault.connect(addr1).deposit(amount);

        // 5% of 100 = 5. User gets 95.
        const expectedBalance = ethers.parseEther("95");
        expect(await vault.balanceOf(addr1.address)).to.equal(expectedBalance);
    });

    it("should allow withdrawals and update balances", async function () {
        const amount = ethers.parseEther("100");
        await vault.connect(addr1).deposit(amount);

        const balance = await vault.balanceOf(addr1.address);
        await vault.connect(addr1).withdraw(balance);

        expect(await vault.balanceOf(addr1.address)).to.equal(0);
    });

    it("should prevent withdrawal of more than balance", async function () {
        const amount = ethers.parseEther("100");
        await vault.connect(addr1).deposit(amount);

        const balance = await vault.balanceOf(addr1.address);
        await expect(vault.connect(addr1).withdraw(balance + 1n)).to.be.revertedWith("Insufficient balance");
    });

    it("should prevent reinitialization", async function () {
        await expect(vault.initialize(await token.getAddress(), owner.address, depositFee)).to.be.revertedWith("Initializable: contract is already initialized");
    });
});
