// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import "./TokenVaultV1.sol";
import "@openzeppelin/contracts-upgradeable/security/PausableUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract TokenVaultV2 is TokenVaultV1, PausableUpgradeable {
    using SafeERC20 for IERC20;
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    uint256 public yieldRate; // Basis points (e.g. 500 = 5%)
    mapping(address => uint256) public lastClaimTime;
    mapping(address => uint256) public yieldAccrued;

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address _token, address _admin, uint256 _depositFee, uint256 _yieldRate) public initializer {
        TokenVaultV1.initialize(_token, _admin, _depositFee);
        __Pausable_init();
        yieldRate = _yieldRate;
    }

    function initializeV2(uint256 _yieldRate) external reinitializer(2) {
        __Pausable_init();
        yieldRate = _yieldRate;
    }

    // Override deposit to add pause check using the Pausable modifier
    // But we cannot easily override 'deposit' if it wasn't virtual in V1?
    // TokenVaultV1.deposit is NOT virtual.
    // I should make V1 functions virtual to allowed overrides.
    // The prompt for V1 requirement doesn't say "virtual", but for UUPS and extensibility, I should make them virtual.
    // I need to update TokenVaultV1.sol to be virtual.
    // Wait, if I cannot change V1 (simulating immutable), how do I add 'whenNotPaused'?
    // I can overload? No.
    // I MUST edit V1 to make methods virtual. I have access to V1. It's not deployed yet.
    // So I will update TokenVaultV1.sol to include 'virtual'.

    function pauseDeposits() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpauseDeposits() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    function isDepositsPaused() external view returns (bool) {
        return paused();
    }

    function setYieldRate(uint256 _yieldRate) external onlyRole(DEFAULT_ADMIN_ROLE) {
        yieldRate = _yieldRate;
    }

    function getYieldRate() external view returns (uint256) {
        return yieldRate;
    }

    function claimYield() external returns (uint256) {
        _updateYield(msg.sender);
        uint256 payout = yieldAccrued[msg.sender];
        if (payout > 0) {
            yieldAccrued[msg.sender] = 0;
            // Transfer yield? Use mock logic or mint?
            // "Yield Generation" -> where does it come from? 
            // "TokenVault protocol" -> typically pays from reserves?
            // "If user deposits..." -> Vault holds tokens.
            // If I pay yield, I need more tokens in the vault than deposits.
            // Or I mint detailed tokens?
            // Prompt: "V2 adding yield generation... yield accrued properly... Claim yield"
            // It says "claimYield() external returns (uint256)".
            // I will assume the vault has extra funds or mints them?
            // "TokenVaultV1... deposit... withdraw..."
            // I'll assume for this task I transfer using the `token` contract.
            // I just check balance? Or assume sufficiency. I'll use safeTransfer.
            token.safeTransfer(msg.sender, payout);
        }
        return payout;
    }

    function getUserYield(address user) external view returns (uint256) {
        return yieldAccrued[user] + _calculatePendingYield(user);
    }

    function _updateYield(address user) internal {
        uint256 pending = _calculatePendingYield(user);
        if (pending > 0) {
            yieldAccrued[user] += pending;
        }
        lastClaimTime[user] = block.timestamp;
    }

    function _calculatePendingYield(address user) internal view returns (uint256) {
        uint256 timeStart = lastClaimTime[user];
        if (timeStart == 0) {
            // Should we count from now? Or 0?
            // If 0, it means they never interacted in V2.
            // If they have V1 balance?
            // Strategy: Treat timeStart as block.timestamp if 0. (No retroactive yield)
            // But this must be set upon first interaction in V2?
            // If I rely on this view, it returns 0.
            return 0;
        }
        uint256 elapsed = block.timestamp - timeStart;
        uint256 balance = balanceOf(user);
        return (balance * yieldRate * elapsed) / (365 days * 10000);
    }
    
    // We need to hook into deposit/withdraw to update yield markers!
    // So I DO need to override deposit/withdraw.
    // I will go back and make V1 virtual.

    function deposit(uint256 amount) public override whenNotPaused {
        _updateYield(msg.sender);
        if (lastClaimTime[msg.sender] == 0) { // First interaction
             lastClaimTime[msg.sender] = block.timestamp;
        }
        super.deposit(amount);
    }

    function withdraw(uint256 amount) public virtual override {
        _updateYield(msg.sender);
        super.withdraw(amount);
    }

    function getImplementationVersion() external pure override virtual returns (string memory) {
        return "V2";
    }

    /**
     * @dev Gap for V2 specifics.
     * V1 Gap: 46 slots.
     * V1 is inherited.
     * V2 adds: 
     * - PausableUpgradeable (adds 2 slots: _paused, __gap[49]) -> Wait, PausableUpgradeable in OZ 4.x adds 50 slots gap?
     *   Actually PausableUpgradeable has internal state `_paused` (bool -> uint8? no, bool takes 1 slot in storage if packed? It's boolean inside Context?).
     *   Reference: PausableUpgradeable uses `bool private _paused;`.
     *   AND it has `uint256[49] private __gap;`.
     * - yieldRate (1 slot)
     * - lastClaimTime (1 slot - mapping hash doesn't take slot but "variable" does? No, mappings don't take sequential slots, but the placeholder does? No, mapping declaration takes a slot for the seed? NO. Mappings take ZERO storage slots in the layout conceptually, but collisions?)
     *   Solidity storage layout: Mappings take a slot in the "layout" order for the salt. Yes.
     *   So `lastClaimTime` (1 slot), `yieldAccrued` (1 slot), `yieldRate` (1 slot).
     * Total V2 vars: 3 slots.
     * + PausableUpgradeable storage.
     * 
     * Gap calculation:
     * Be careful. Inheritance appends.
     * TokenVaultV1 (50 reserved, used 2+? (token, fee, balances(1), totalDep(1)?).
     * V1: 
     *  AccessControl? (YES)
     *  UUPS (NO)
     *  token (1)
     *  fee (1)
     *  balances (1)
     *  total (1)
     *  __gap[46]
     * 
     * V2 inherits V1. Storage starts after V1 gap.
     * V2 inherits PausableUpgradeable. Storage starts after V2... wait.
     * The order of inheritance: `contract A is B, C`. A's storage is B, then C, then A.
     * `TokenVaultV2 is TokenVaultV1, PausableUpgradeable`.
     * 1. TokenVaultV1 storage.
     * 2. PausableUpgradeable storage.
     * 3. TokenVaultV2 storage.
     * 
     * Variables in V2: yieldRate, lastClaimTime, yieldAccrued. 3 slots.
     * Gap size? 50 - 3 = 47.
     */
    uint256[47] private __gap;
}
