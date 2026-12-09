const express = require('express');
const multer = require('multer');
const router = express.Router();
const dreController = require('../controllers/dreController');
const { protect, admin } = require('../middlewares/authMiddleware');

const nfPdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const isPdfMime = file.mimetype === 'application/pdf';
        const isPdfExt = /\.pdf$/i.test(file.originalname || '');
        if (isPdfMime || isPdfExt) {
            return cb(null, true);
        }
        return cb(new Error('Envie apenas arquivos PDF (.pdf) da Nota Fiscal.'));
    }
});

function optionalNfPdfUpload(req, res, next) {
    if (!req.is('multipart/form-data')) return next();
    nfPdfUpload.single('nfPdf')(req, res, (err) => {
        if (err) {
            return res.status(400).json({ error: err.message || 'Erro no upload do PDF da NFS-e.' });
        }
        next();
    });
}

router.use(protect);
router.use(admin);

router.get('/', dreController.getDre);
router.post('/expenses', dreController.createExpense);
router.post('/expenses/copy-previous', dreController.copyPreviousFixedExpenses);
router.put('/expenses/:id', dreController.updateExpense);
router.delete('/expenses/:id', dreController.deleteExpense);
router.post('/sync-ads', dreController.syncAdsSpend);
router.post('/recurring-rules', dreController.saveRecurringRules);
router.post('/fiscal-config', dreController.saveFiscalConfig);
router.post('/cnpj-nf/:paymentId', optionalNfPdfUpload, dreController.markCnpjNfStatus);
router.post('/card-transactions/import', dreController.importCardTransactions);
router.patch('/card-transactions/:id', dreController.updateCardTransaction);
router.delete('/card-transactions', dreController.clearCardInvoiceMonth);
router.get('/export/csv', dreController.exportCsv);
router.get('/export/excel', dreController.exportExcel);

module.exports = router;
