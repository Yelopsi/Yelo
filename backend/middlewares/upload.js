// backend/middleware/upload.js
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
    const mime = file.mimetype.toLowerCase();
    const ext = path.extname(file.originalname).toLowerCase();
    
    // Proteção rigorosa contra SVG / Stored XSS
    if (mime.includes('svg') || ext === '.svg') {
        return cb(new Error('Arquivos SVG não são permitidos por segurança.'), false);
    }

    if (mime.startsWith('image/') && (mime.includes('jpeg') || mime.includes('jpg') || mime.includes('png') || mime.includes('webp'))) {
        cb(null, true);
    } else {
        cb(new Error('Apenas arquivos de imagem (JPEG, PNG, WebP) são permitidos!'), false);
    }
};

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // Limite de 10MB
    fileFilter: fileFilter
});

// Validação rigorosa de Magic Bytes (Header do Arquivo) para prevenir spoofing de extensão/MIME
const magicBytesValidator = (req, res, next) => {
    if (!req.file) return next();

    const buffer = req.file.buffer;
    if (!buffer || buffer.length < 4) {
        return res.status(400).json({ error: 'Arquivo corrompido ou vazio.' });
    }

    const hex = buffer.toString('hex', 0, 4).toUpperCase();
    
    // Assinaturas conhecidas (Magic Numbers)
    const isJPEG = hex.startsWith('FFD8FF');
    const isPNG = hex.startsWith('89504E47');
    const isWEBP = hex.startsWith('52494646') && buffer.toString('hex', 8, 12).toUpperCase() === '57454250';

    if (!isJPEG && !isPNG && !isWEBP) {
        return res.status(415).json({ error: 'Formato de arquivo inválido. Assinatura binária não corresponde a uma imagem segura.' });
    }

    next();
};

const videoDiskStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, os.tmpdir()),
    filename: (req, file, cb) => {
        const safeExt = path.extname(file.originalname || '').toLowerCase();
        const allowedExt = ['.mp4', '.mov', '.m4v', '.webm'].includes(safeExt) ? safeExt : '.mp4';
        cb(null, `yelo-reel-${Date.now()}-${Math.round(Math.random() * 1e6)}${allowedExt}`);
    }
});

const videoFileFilter = (req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedMimes = ['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/webm'];
    const allowedExts = ['.mp4', '.mov', '.m4v', '.webm'];

    if (allowedMimes.includes(mime) || (mime === 'application/octet-stream' && allowedExts.includes(ext))) {
        cb(null, true);
    } else {
        cb(new Error('Formato inválido. Envie vídeos em MP4, MOV ou WebM.'), false);
    }
};

const uploadPresentationVideo = multer({
    storage: videoDiskStorage,
    limits: { fileSize: 95 * 1024 * 1024 }, // Fallback server até 95MB
    fileFilter: videoFileFilter
});

const removeTempFileQuietly = (filePath) => {
    if (!filePath) return;
    fs.unlink(filePath, () => {});
};

const videoMagicBytesValidator = async (req, res, next) => {
    if (!req.file || !req.file.path) return next();

    let handle;
    try {
        handle = await fs.promises.open(req.file.path, 'r');
        const header = Buffer.alloc(16);
        const { bytesRead } = await handle.read(header, 0, 16, 0);
        if (bytesRead < 8) {
            removeTempFileQuietly(req.file.path);
            return res.status(400).json({ error: 'Arquivo de vídeo corrompido ou vazio.' });
        }

        const isMp4OrMov = header.toString('ascii', 4, 8) === 'ftyp';
        const isWebm = header.slice(0, 4).toString('hex').toUpperCase() === '1A45DFA3';

        if (!isMp4OrMov && !isWebm) {
            removeTempFileQuietly(req.file.path);
            return res.status(415).json({ error: 'Formato de arquivo inválido. A assinatura do vídeo deve ser MP4, MOV ou WebM.' });
        }
        next();
    } catch (err) {
        removeTempFileQuietly(req.file.path);
        return res.status(400).json({ error: 'Não foi possível validar o arquivo de vídeo.' });
    } finally {
        if (handle) {
            await handle.close().catch(() => {});
        }
    }
};

exports.uploadProfilePhoto = upload;
exports.uploadCrpDocument = upload;
exports.magicBytesValidator = magicBytesValidator;
exports.uploadPresentationVideo = uploadPresentationVideo;
exports.videoMagicBytesValidator = videoMagicBytesValidator;