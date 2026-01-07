// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import "./TokenVaultV2.sol";

contract TokenVaultV3 is TokenVaultV2 {
    uint256 public withdrawalDelay; // in seconds
    struct WithdrawalRequest {
        uint256 amount;
        uint256 requestTime;
    }
    mapping(address => WithdrawalRequest) public withdrawalRequests;

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address _token, address _admin, uint256 _depositFee, uint256 _yieldRate, uint256 _withdrawalDelay) public initializer {
        TokenVaultV2.initialize(_token, _admin, _depositFee, _yieldRate);
        withdrawalDelay = _withdrawalDelay;
    }

    // Functions from V1/V2 that need override?
    // We override withdraw to disable direct access.
    
    function setWithdrawalDelay(uint256 _delaySeconds) external onlyRole(DEFAULT_ADMIN_ROLE) {
        withdrawalDelay = _delaySeconds;
    }

    function getWithdrawalDelay() external view returns (uint256) {
        return withdrawalDelay;
    }

    function requestWithdrawal(uint256 amount) external whenNotPaused {
        require(amount > 0, "Amount must be greater than 0");
        require(balanceOf(msg.sender) >= amount, "Insufficient balance");
        
        withdrawalRequests[msg.sender] = WithdrawalRequest({
            amount: amount,
            requestTime: block.timestamp
        });
    }

    function executeWithdrawal() external whenNotPaused returns (uint256) {
        WithdrawalRequest memory req = withdrawalRequests[msg.sender];
        require(req.amount > 0, "No pending request");
        require(block.timestamp >= req.requestTime + withdrawalDelay, "Withdrawal delay not met");
        
        uint256 amount = req.amount;
        delete withdrawalRequests[msg.sender];
        
        // Use super.withdraw to handle yield updates and transfer
        // Note: super.withdraw calls V2.withdraw
        super.withdraw(amount);
        
        return amount;
    }

    function getWithdrawalRequest(address user) external view returns (uint256 amount, uint256 requestTime) {
        WithdrawalRequest memory req = withdrawalRequests[user];
        return (req.amount, req.requestTime);
    }

    function emergencyWithdraw() external returns (uint256) {
        // "bypasses delay"
        // Should withdraw full balance?
        uint256 amount = balanceOf(msg.sender);
        require(amount > 0, "No balance");
        
        // Clear any pending request
        delete withdrawalRequests[msg.sender];

        // Call super.withdraw
        super.withdraw(amount);
        
        return amount;
    }

    // Disable direct withdrawals
    function withdraw(uint256) public pure override {
        revert("Use requestWithdrawal");
    }

    function getImplementationVersion() external pure override returns (string memory) {
        return "V3";
    }

    /**
     * @dev Gap for V3 specifics.
     * V2 Gap: 47 slots.
     * V3 adds:
     * - withdrawalDelay (1 slot)
     * - withdrawalRequests (1 slot)
     * Total: 2 slots.
     * New Gap: 47 - 2 = 45.
     */
    uint256[45] private __gap;
}
