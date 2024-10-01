const Audit = require('../models/audit');


// exports.createAudit = async (req, res) => {
//     try {
//         const { restaurant_id, actions, action_details, performed_by } = req.body;
//         const audit = new Audit({
//             restaurant_id,
//             actions,
//             action_details,
//             performed_by
//         })
//         await audit.save();
//         res.status(201).json(audit)
//     } catch (err) {
//         res.status(400).json({ error: err.message });
//     }
// }

// exports.getAudits = async(req, res) => {
//     try {
//         const audits = await Audit.find();
//         res.status(200).json({ audits })
//     } catch (err) {
//         res.status(500).json({ error: err.message })
//     }
    
// }

// exports.getAuditsById = async (req, res) => {
//     try {
//         const audit = await Audit.findById();
//         res.status(200).json({audit})
//     } catch (err) {
//         res.status(500).json({error: err.message});
//     }
// }

exports.createAudit = async function (req, res) {
   try { 
    const {restaurant_id, actions, gst_no, space_types, amenities, address} = req.body;
    const audit = await Audit.create({restaurant_id, gst_no, actions, space_types, amenities, address});
    await audit.save();
    res.status(200).json({
        sucess: true,
        data: audit
    });
   }catch (err) {
        res.status(500).json({
            sucess: false,
            message: 'An error has occured in creating the audit',
            error: err.message
        });

    }
}

exports.getAuditReportById = async function (req, res) {
    try { 
        const restaurantId = req.user.id;
        const audits = await Audit.find({restaurant_id: restaurantId});

        res.status(200).json({
            sucess: true,
            data: audits
        });
       }catch (err) {
            res.status(500).json({
                sucess: false,
                message: 'An error has occured in getting the audit report by id',
                error: err.message
            });
        }
}

exports.getAllAudits = async function (req, res) {
    try { 
        const audits = await Audit.find();

        res.status(200).json({
            sucess: true,
            data: audits
        });
       }catch (err) {
            res.status(500).json({
                sucess: false,
                message: 'An error has occured in getting all the audits',
                error: err.message
            });
        }
}