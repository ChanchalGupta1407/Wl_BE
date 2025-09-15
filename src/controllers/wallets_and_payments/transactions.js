const Transaction = require("../../models/transaction");
const User = require("../../models/user");

exports.addtransactions = async(req, res) => {
    try {
        const { referral_partner_id, wallet_id, amount, transactionType, description, status, reference_id } = req.body;

        const transaction = await Transaction.create({
            referral_partner_id: referral_partner_id,
            wallet_id,
            amount, 
            transactionType,
            description,
            status: status || 'pending',
            reference_id,
        });
        
        await transaction.save();

        res.status(201).json({
            success: true,
            message: "Transaction added successfully.",
            transaction: {
                transaction:transaction._id,
                user_id: referral_partner_id,
                wallet_id: wallet_id,
                balance: amount,
                type: transactionType,
                description: description,
                status: status,
                reference_id: reference_id
            }
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Sever error in creating a transaction.",
            error: error.message,
        })
    }
};

exports.totalTransactions = async(req, res) => {
    try {
        const { page, limit } = req.query;
        const skip = (page - 1) * limit;

        const transactions = await Transaction.find();
        const totalTransactions = await Transaction.countDocuments();

        res.status(200).json({
            success: true,
            message: "Fetched all transacrtions",
            data: transactions,
            totalDocuments: totalTransactions,
            totalPages: Math.ceil(totalTransactions / limit),
            currentPage: page,
            transactionsPerPage: limit
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Server Error in fetching all transactions",
            error: error.message,
        });
    }
};

exports.transactionHistory = async(req, res) => { 
    try {
        const referral_partner_id = req.body;

        const transactions = await Transaction.findMany({ referral_partner_id });

        res.status(200).json({
            status: true,
            message: " fetched transaction histroy of Referral partner",
            data: transactions
        });
    } catch (error) {
        res.status(500).json({
            status: false,
            message: "Server Error occured in fetching transaction history",
            error: error.message
        })
    }
}