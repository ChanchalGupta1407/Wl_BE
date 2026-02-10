module.exports = {
  commission: {
    // The percentage of the onboarding fee that goes to the referral partner.
    // For example, if the onboarding fee is 500 and the commission is 20%,
    // the referral partner will get 100.
    percentage: 20,
    // The fixed amount the referral partner gets for each successful onboarding.
    // This will be used if the percentage is not set or is 0.
    fixedAmount: 100,
    // The total onboarding fee collected from the entity.
    onboardingFee: 1000,
  },
};
