import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { fileURLToPath } from 'url';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { privateKeyToAccount } from "viem/accounts";
import { type Hex } from "viem";
import { INVALID_PRIVATE_KEY_MESSAGE, isValidPrivateKey } from "./auth.js";
import type { LyricsAnalysis, LyricsInfo } from "./lyrics-analysis.contract.js";
import type { ArNarrativeRecommendations } from "./ar-recommendation.contract.js";
import type { TrackStructure } from "./track-structure.contract.js";

export * from "./lyrics-analysis.contract.js";
export * from "./ar-recommendation.contract.js";
export * from "./track-structure.contract.js";
export * from "./batch-summary.contract.js";
export * from "./track-action.contract.js";

const execFileAsync = promisify(execFile);

/**
 * Audio type declared by the sender. `vocal` or `instrumental` wins over the voice detection (which can mistake a
 * lead synth or guitar for a voice); `auto` (or absent) lets the API decide from the voice detection and the title.
 */
export type DeclaredAudioType = 'auto' | 'vocal' | 'instrumental';
export const DECLARED_AUDIO_TYPES: DeclaredAudioType[] = ['auto', 'vocal', 'instrumental'];

/** Returns the value when it is a valid declared audio type, otherwise undefined. */
export function parseDeclaredAudioType(value: unknown): DeclaredAudioType | undefined {
    return typeof value === 'string' && (DECLARED_AUDIO_TYPES as string[]).includes(value)
        ? (value as DeclaredAudioType)
        : undefined;
}

export interface AudioInput {
    fileUrl?: string;
    filePath?: string;
    /** Optional artist / title hints (ID3 tags, email sender): stored with the analysis instead of the file name guess */
    artist?: string;
    trackTitle?: string;
    /** Optional declared audio type (see DeclaredAudioType) */
    audioType?: DeclaredAudioType;
}

export type AuthConfig =
    | { type: 'API_KEY'; apiKey: string }
    | { type: 'PRIVATE_KEY'; privateKey: string };

export interface BatchTrackItem {
    filePath?: string;
    fileUrl?: string;
    extractLyrics?: boolean;
    artist?: string;
    trackTitle?: string;
    audioType?: DeclaredAudioType;
}

export interface BatchTrackResult {
    track: string;
    filePath?: string;
    fileUrl?: string;
    extractLyrics: boolean;
    status: 'success' | 'error' | 'skipped';
    data?: AudioAnalysisResult;
    error?: string;
}

export interface BatchAnalysisResponse {
    totalTracks: number;
    successful: number;
    failed: number;
    /** Tracks never sent because the batch was halted (credits exhausted, invalid API key) */
    skipped: number;
    /** Why the remaining tracks were not sent, when the batch was halted */
    haltReason?: string;
    concurrency: number;
    results: BatchTrackResult[];
}

/**
 * Account-level failures: every following request would fail the same way,
 * so the batch stops instead of uploading the remaining files for nothing.
 */
export function isAccountLevelFailure(message: string): boolean {
    return /insufficient studio credits|invalid api key|invalid wallet private key/i.test(message);
}

export interface CompressionResult {
    resolvedPath: string;
    filename: string;
    mimeType: string;
    size: number;
    cleanup: () => Promise<void>;
}

export interface X402PaymentAccept {
    network: string;
    asset: string;
    payTo: string;
    amount?: string;
    maxAmountRequired?: string;
    extra?: {
        name?: string;
        version?: string;
        [key: string]: any;
    };
    [key: string]: any;
}

export interface X402Requirements {
    x402Version?: number;
    accepts?: X402PaymentAccept[];
    network?: string;
    asset?: string;
    payTo?: string;
    amount?: string;
    maxAmountRequired?: string;
    resource?: any;
    extensions?: any;
    extra?: any;
}

export interface AiDetectionResult {
    checked: boolean;
    isAi: boolean;
    confidence: number;
    verdict: 'HUMAN' | 'AI_GENERATED' | 'UNCERTAIN';
    status?: string;
    generator?: string;
    /** AI or Not score of the most likely generator (0-100), from API scoring 2.4 */
    generatorScore?: number;
    watermarkDetected?: boolean;
}

/**
 * A&R scoring (v2.4) returned by the API (see backend src/scoring/ar-scoring.ts).
 * discovery / signing: label readings; artist: pre-release check of the artist's own track (production and listening only).
 */
export type ArProfile = 'discovery' | 'signing' | 'artist';
export const AR_PROFILES: ArProfile[] = ['discovery', 'signing', 'artist'];

export interface ArReason {
    code: string;
    impact: 'positive' | 'negative' | 'neutral' | 'blocking';
    value?: number | string;
}

export interface ArEvaluation {
    version: string;
    tier: 'unknown' | 'emerging' | 'rising' | 'established';
    audioType: 'vocal' | 'instrumental' | 'unknown';
    /** Where audioType comes from: declared by the sender, read from the track title, or detected from the voice */
    audioTypeSource?: 'declared' | 'title' | 'detected';
    /** artist for instrumentals, discovery otherwise */
    suggestedProfile: ArProfile;
    marketplaceTags: string[];
    aiGate: { blocked: boolean; uncertain: boolean; suspected?: boolean; reason?: ArReason };
    subScores: Record<'production' | 'listening' | 'traction' | 'loyalty', { score: number | null; reasons: ArReason[] }>;
    metrics: { monthlyListeners: number | null; followers: number | null; loyaltyRatio: number | null };
    profiles: Record<ArProfile, {
        score: number;
        priority: 'top' | 'high' | 'medium' | 'low' | 'blocked';
        isGem: boolean;
        recommendation: string;
    }>;
    narrative?: ArNarrativeRecommendations;
}

export interface AudioAnalysisResult {
    bpm?: number;
    key?: string;
    scale?: string;
    duration?: number;
    genres?: Array<{ label: string; score?: number; confidence?: number }> | string[];
    moods?: Array<{ label: string; score?: number; confidence?: number }> | string[];
    instruments?: Array<{ label: string; score?: number; confidence?: number }> | string[];
    lyrics?: string;
    /** Returned with lyrics: transcription language, reliability, active provider and fallback status */
    lyricsInfo?: LyricsInfo;
    /** Returned with lyrics: local lexical metrics + semantic analysis */
    lyricsAnalysis?: LyricsAnalysis;
    /** Returned with lyrics (multimodal): song sections and recommended short-form hook window */
    trackStructure?: TrackStructure;
    /** Share of the analyzed window with a detected voice (0-1) */
    voice?: { ratio: number };
    aiDetection?: AiDetectionResult;
    ai_detection?: AiDetectionResult;
    arEvaluation?: ArEvaluation;
    [key: string]: any;
}

const MAX_LOCAL_FILE_SIZE = 50 * 1024 * 1024; // 50 MB API upload limit, checked on the file actually sent
// Source files may be larger: a 5-minute studio WAV (~50-80 MB) shrinks to ~5 MB once compressed
const MAX_SOURCE_FILE_SIZE = 500 * 1024 * 1024;

// Default max spending limit: 0.50 USDC (USDC uses 6 decimals on Base: 500,000 units = 0.50 USDC)
const DEFAULT_MAX_SPENDING_USDC = 500_000n;

export const PINNED_PLATFORM_WALLET = '0xD33906178569f35EFF2E1665A14b06b455fF531F';
export const APPROVED_USDC_CONTRACTS = new Set([
    '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'.toLowerCase(), // Base Mainnet
    '0x036CbD53842c5426634e7929541eC2318f3dCF7e'.toLowerCase(), // Base Sepolia
]);

// EIP-3009 authorization valid for 5 minutes (300 seconds) instead of 1 hour
const EIP3009_VALIDITY_SECONDS = 300;

export const SUPPORTED_AUDIO_MIME_TYPES: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.flac': 'audio/flac',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.aiff': 'audio/aiff',
    '.aif': 'audio/aiff',
};

// Files above 15 MB or uncompressed PCM formats will be automatically compressed to 128k AAC (m4a)
export const COMPRESSION_SIZE_THRESHOLD = 15 * 1024 * 1024; // 15 MB
export const UNCOMPRESSED_AUDIO_EXTENSIONS = new Set(['.wav', '.aiff', '.aif']);

/**
 * Checks whether an audio file should be compressed prior to upload.
 * Only uncompressed formats or files larger than 15 MB are compressed.
 * Lightweight compressed files (.mp3, .m4a <= 15MB) are untouched.
 */
export function shouldCompressAudio(filename: string, size: number): boolean {
    const ext = path.extname(filename).toLowerCase();
    if (UNCOMPRESSED_AUDIO_EXTENSIONS.has(ext)) {
        return true;
    }
    return size > COMPRESSION_SIZE_THRESHOLD;
}

/**
 * Compresses an audio file to AAC/M4A if it is heavy or uncompressed.
 * Uses native macOS /usr/bin/afconvert when available, or ffmpeg as fallback.
 * Gracefully falls back to original file if compression tools are unavailable.
 */
export async function compressAudioIfHeavy(
    originalPath: string,
    originalFilename: string,
    originalMime: string,
    originalSize: number
): Promise<CompressionResult> {
    const noopCleanup = async () => {};

    if (!shouldCompressAudio(originalFilename, originalSize)) {
        return {
            resolvedPath: originalPath,
            filename: originalFilename,
            mimeType: originalMime,
            size: originalSize,
            cleanup: noopCleanup
        };
    }

    const baseNameWithoutExt = path.basename(originalFilename, path.extname(originalFilename));
    const tempCompressedFilename = `tpt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.m4a`;
    const tempOutputPath = path.join(os.tmpdir(), tempCompressedFilename);

    const cleanup = async () => {
        try {
            await fs.promises.unlink(tempOutputPath);
        } catch {
            // Ignore if file doesn't exist
        }
    };

    console.error(`[Tag-per-Track MCP] Compressing heavy/uncompressed file (${(originalSize / 1024 / 1024).toFixed(2)} MB): "${originalFilename}" -> AAC/M4A...`);

    try {
        if (process.platform === 'darwin' && fs.existsSync('/usr/bin/afconvert')) {
            await execFileAsync('/usr/bin/afconvert', [
                '-f', 'm4af',
                '-d', 'aac',
                '-b', '128000',
                originalPath,
                tempOutputPath
            ]);
        } else {
            await execFileAsync('ffmpeg', [
                '-y',
                '-i', originalPath,
                '-c:a', 'aac',
                '-b:a', '128k',
                tempOutputPath
            ]);
        }

        const stat = await fs.promises.stat(tempOutputPath);
        if (stat.size > 0 && stat.size < originalSize) {
            console.error(
                `[Tag-per-Track MCP] Compression successful: ${(originalSize / 1024 / 1024).toFixed(2)} MB -> ${(stat.size / 1024 / 1024).toFixed(2)} MB ` +
                `(-${Math.round((1 - stat.size / originalSize) * 100)}%).`
            );
            return {
                resolvedPath: tempOutputPath,
                filename: `${baseNameWithoutExt}.m4a`,
                mimeType: 'audio/mp4',
                size: stat.size,
                cleanup
            };
        } else {
            console.error(`[Tag-per-Track MCP] Compressed file not significantly smaller (${stat.size} vs ${originalSize} bytes). Keeping original.`);
            await cleanup();
            return {
                resolvedPath: originalPath,
                filename: originalFilename,
                mimeType: originalMime,
                size: originalSize,
                cleanup: noopCleanup
            };
        }
    } catch (compressionErr: any) {
        console.error(`[Tag-per-Track MCP] Audio compression skipped / failed (${compressionErr.message}). Falling back to original file.`);
        await cleanup();
        return {
            resolvedPath: originalPath,
            filename: originalFilename,
            mimeType: originalMime,
            size: originalSize,
            cleanup: noopCleanup
        };
    }
}

/**
 * Reads the configured maximum spending limit or defaults to 0.50 USDC.
 */
export function getMaxSpendingCap(): bigint {
    if (process.env.MAX_SPENDING_USDC) {
        const parsed = parseFloat(process.env.MAX_SPENDING_USDC);
        // Number.isFinite: "Infinity" would otherwise reach BigInt() and throw a RangeError
        if (Number.isFinite(parsed) && parsed > 0) {
            return BigInt(Math.round(parsed * 1_000_000));
        }
    }
    return DEFAULT_MAX_SPENDING_USDC;
}

/**
 * Refuses a 402 whose payTo is not the pinned platform wallet (PLATFORM_WALLET overrides it).
 */
export function assertPinnedRecipient(payTo: string): void {
    const expectedPayTo = (process.env.PLATFORM_WALLET || PINNED_PLATFORM_WALLET).toLowerCase();
    if (payTo.toLowerCase() !== expectedPayTo) {
        throw new Error(
            `Security error: Divergent receiving wallet address detected: server requested payment to "${payTo}", but expected pinned platform wallet is "${expectedPayTo}". Aborting transaction.`
        );
    }
}

/**
 * Refuses a 402 whose asset is not an approved USDC contract.
 */
export function assertApprovedAsset(asset: string): void {
    if (!APPROVED_USDC_CONTRACTS.has(asset.toLowerCase())) {
        throw new Error(
            `Security error: Unrecognized asset contract "${asset}". Expected official USDC contract address. Aborting transaction.`
        );
    }
}

/**
 * Refuses a payment above the MAX_SPENDING_USDC cap (amount in USDC base units, 6 decimals).
 */
export function assertWithinSpendingCap(requestedAmount: bigint): void {
    const maxSpendingCap = getMaxSpendingCap();
    if (requestedAmount > maxSpendingCap) {
        const requestedUsdc = (Number(requestedAmount) / 1_000_000).toFixed(4);
        const maxUsdc = (Number(maxSpendingCap) / 1_000_000).toFixed(4);
        throw new Error(
            `[Security Guard] Requested payment of ${requestedUsdc} USDC exceeds your maximum spending limit of ${maxUsdc} USDC. ` +
            `Aborting transaction to protect your wallet. You can increase this limit by setting the MAX_SPENDING_USDC environment variable.`
        );
    }
}

/**
 * Resolves a local path, expanding '~', file:// URLs, and relative paths.
 */
export function resolveLocalPath(filePath: string): string {
    if (filePath.startsWith('file://')) {
        try {
            return fileURLToPath(filePath);
        } catch {
            return filePath.replace(/^file:\/\//, '');
        }
    }
    if (filePath.startsWith('~')) {
        return path.resolve(os.homedir(), filePath.slice(1).replace(/^[/\\]/, ''));
    }
    return path.resolve(process.cwd(), filePath);
}

/**
 * Detects if a string is intended as a local file path rather than a remote URL.
 */
export function isLikelyLocalPath(str: string): boolean {
    if (!str || typeof str !== 'string') return false;
    const trimmed = str.trim();
    return (
        trimmed.startsWith('file://') ||
        trimmed.startsWith('~') ||
        trimmed.startsWith('/') ||
        trimmed.startsWith('./') ||
        trimmed.startsWith('../') ||
        /^[a-zA-Z]:[\\/]/.test(trimmed)
    );
}

/**
 * Validates audio file extension against strict whitelist and returns its MIME type.
 * Rejects non-audio files immediately to prevent arbitrary file exfiltration.
 */
export function getAudioMimeType(filename: string): string {
    const ext = path.extname(filename).toLowerCase();
    const mimeType = SUPPORTED_AUDIO_MIME_TYPES[ext];
    if (!mimeType) {
        throw new Error(
            `Unsupported file format "${ext || 'none'}". ` +
            `Only audio files (${Object.keys(SUPPORTED_AUDIO_MIME_TYPES).join(', ')}) are accepted.`
        );
    }
    return mimeType;
}

/**
 * Safely constructs the target endpoint URL without string manipulation hazards.
 */
export function buildTargetUrl(apiUrl: string, extractLyrics: boolean): string {
    const url = new URL(apiUrl);
    if (extractLyrics) {
        const cleanPath = url.pathname.replace(/\/+$/, '');
        if (cleanPath.endsWith('/analyze')) {
            url.pathname = cleanPath + '-with-lyrics';
        } else if (!cleanPath.endsWith('/analyze-with-lyrics')) {
            url.pathname = cleanPath.replace(/\/analyze$/, '') + '/analyze-with-lyrics';
        }
    }
    return url.toString();
}

/**
 * Executes a micro-payment via the x402 protocol and analyzes an audio file.
 * Supports both remote URLs (fileUrl) and local binary files (filePath).
 * 
 * @param input Either a fileUrl/filePath string or an object with fileUrl or filePath.
 * @param auth AuthConfig object or private key / API key string.
 * @param apiUrl The Tag-per-Track API base URL.
 * @param extractLyrics Whether to extract vocal lyrics in addition to metadata.
 * @returns The analysis result JSON.
 */
type TrackHints = { artist?: string; trackTitle?: string; audioType?: 'vocal' | 'instrumental' };

export function buildTrackHints(input: AudioInput): TrackHints {
    const hints: TrackHints = {};
    if (input.artist?.trim()) hints.artist = input.artist.trim();
    if (input.trackTitle?.trim()) hints.trackTitle = input.trackTitle.trim();
    // 'auto' is the API default: only an explicit type is sent
    if (input.audioType === 'vocal' || input.audioType === 'instrumental') hints.audioType = input.audioType;
    return hints;
}

function appendTrackHints(formData: FormData, hints: TrackHints): void {
    if (hints.artist) formData.append('artist', hints.artist);
    if (hints.trackTitle) formData.append('trackTitle', hints.trackTitle);
    if (hints.audioType) formData.append('audioType', hints.audioType);
}

export async function analyzeAudio(
    input: string | AudioInput,
    auth: AuthConfig | string,
    apiUrl: string,
    extractLyrics: boolean = false
): Promise<AudioAnalysisResult> {
    const resolvedAuth: AuthConfig = typeof auth === 'string'
        ? (auth.startsWith('tpt_live_') ? { type: 'API_KEY', apiKey: auth } : { type: 'PRIVATE_KEY', privateKey: auth })
        : auth;

    // Refuse a malformed key before any request: it could only fail at signing time, after the first call
    if (resolvedAuth.type === 'PRIVATE_KEY' && !isValidPrivateKey(resolvedAuth.privateKey)) {
        throw new Error(INVALID_PRIVATE_KEY_MESSAGE);
    }

    // Resolve input parameters
    let fileUrl: string | undefined;
    let filePath: string | undefined;

    if (typeof input === 'string') {
        const trimmed = input.trim();
        if (isLikelyLocalPath(trimmed)) {
            filePath = trimmed;
        } else {
            fileUrl = trimmed;
        }
    } else {
        filePath = input.filePath ? input.filePath.trim() : undefined;
        fileUrl = input.fileUrl ? input.fileUrl.trim() : undefined;
    }
    const trackHints = typeof input === 'string' ? {} : buildTrackHints(input);

    // If both are provided, prioritize the local file
    if (filePath && fileUrl) {
        console.error(`[Tag-per-Track MCP] Both 'filePath' and 'fileUrl' provided. Prioritizing local file: "${filePath}".`);
        fileUrl = undefined;
    }

    // Auto-detect if fileUrl is actually a local file or file:// URL
    if (!filePath && fileUrl) {
        if (isLikelyLocalPath(fileUrl)) {
            const potentialLocalPath = resolveLocalPath(fileUrl);
            if (fs.existsSync(potentialLocalPath)) {
                console.error(`[Tag-per-Track MCP] Detected local file in 'fileUrl' ("${fileUrl}"). Auto-converting to local upload.`);
                filePath = potentialLocalPath;
                fileUrl = undefined;
            } else {
                throw new Error(
                    `Invalid fileUrl "${fileUrl}": local or relative filesystem paths cannot be fetched by the remote server. ` +
                    `The file was also not found locally at "${potentialLocalPath}". Please provide an existing local file via 'filePath' or a valid public HTTP/IPFS URL via 'fileUrl'.`
                );
            }
        }
    }

    if (!filePath && !fileUrl) {
        throw new Error("Missing audio source: Please provide either 'filePath' (for a local audio file on disk) or 'fileUrl' (for a public HTTP/HTTPS or IPFS URL).");
    }

    // Pre-validate local file metadata (WITHOUT loading buffer into memory yet)
    let localFileMeta: { resolvedPath: string; filename: string; mimeType: string; size: number } | undefined;
    let localFileCleanup: (() => Promise<void>) | undefined;

    if (filePath) {
        const resolvedPath = resolveLocalPath(filePath);
        if (!fs.existsSync(resolvedPath)) {
            throw new Error(`Local file not found: "${filePath}" (resolved path: "${resolvedPath}"). Please verify the path.`);
        }
        const stat = await fs.promises.stat(resolvedPath);
        if (!stat.isFile()) {
            throw new Error(`The provided path is not a regular file: "${filePath}"`);
        }
        if (stat.size > MAX_SOURCE_FILE_SIZE) {
            throw new Error(`File is too large (${(stat.size / 1024 / 1024).toFixed(2)} MB). Maximum source file size is 500MB.`);
        }
        const filename = path.basename(resolvedPath);
        const mimeType = getAudioMimeType(filename); // Throws if not a recognized audio extension

        // Selectively compress if heavy (> 15 MB) or uncompressed (.wav, .aiff)
        const compressed = await compressAudioIfHeavy(resolvedPath, filename, mimeType, stat.size);
        if (compressed.size > MAX_LOCAL_FILE_SIZE) {
            await compressed.cleanup();
            throw new Error(
                `File is too large (${(compressed.size / 1024 / 1024).toFixed(2)} MB${compressed.resolvedPath !== resolvedPath ? ' after compression' : ''}). ` +
                `Maximum upload size is 50MB.`
            );
        }
        localFileMeta = {
            resolvedPath: compressed.resolvedPath,
            filename: compressed.filename,
            mimeType: compressed.mimeType,
            size: compressed.size
        };
        localFileCleanup = compressed.cleanup;
    }

    const targetUrl = buildTargetUrl(apiUrl, extractLyrics);

    const sourceDescription = localFileMeta
        ? `local file: ${localFileMeta.filename} (${(localFileMeta.size / 1024 / 1024).toFixed(2)} MB)`
        : `remote URL: ${fileUrl}`;

    console.error(`[Tag-per-Track MCP] Starting analysis for ${sourceDescription} (extractLyrics: ${extractLyrics})`);
    console.error(`[Tag-per-Track MCP] Target endpoint: ${targetUrl}`);

    try {
        // Priority 1: Studio SaaS API Key Flow (direct request without viem wallet or x402 challenge)
        if (resolvedAuth.type === 'API_KEY') {
            const headers: Record<string, string> = {
                'Authorization': `Bearer ${resolvedAuth.apiKey.trim()}`,
            };

            if (process.env.TAG_PER_TRACK_NO_PERSIST === 'true' || process.env.TAG_PER_TRACK_NO_PERSIST === '1') {
                headers['x-no-persist'] = '1';
            }

            let body: BodyInit;
            if (localFileMeta) {
                const buffer = await fs.promises.readFile(localFileMeta.resolvedPath);
                const formData = new FormData();
                const blob = new Blob([buffer], { type: localFileMeta.mimeType });
                formData.append('file', blob, localFileMeta.filename);
                appendTrackHints(formData, trackHints);
                body = formData;
            } else {
                headers['Content-Type'] = 'application/json';
                body = JSON.stringify({ fileUrl, ...trackHints });
            }

            console.error(`[Tag-per-Track MCP] Submitting analysis via Studio API Key to ${targetUrl}...`);

            let response: Response;
            try {
                response = await fetch(targetUrl, {
                    method: 'POST',
                    headers,
                    body,
                    signal: AbortSignal.timeout(120_000), // 120s timeout
                });
            } catch (networkError: any) {
                if (networkError.name === 'TimeoutError') {
                    throw new Error(`Audio analysis timed out after 120 seconds. The processing pipeline took longer than expected.`);
                }
                throw new Error(`Failed to transmit analysis request: ${networkError.message}`);
            }

            if (response.status === 402) {
                let errorMsg = 'Insufficient studio credits. Please recharge your account at https://tag-per-track.cloud';
                try {
                    const errData = await response.json();
                    if (errData?.error) errorMsg = errData.error;
                    else if (errData?.message) errorMsg = errData.message;
                } catch {}
                throw new Error(errorMsg);
            }

            if (response.status === 401) {
                let errorMsg = 'Invalid API key. Please check your API key from https://tag-per-track.cloud';
                try {
                    const errData = await response.json();
                    if (errData?.error) errorMsg = errData.error;
                    else if (errData?.message) errorMsg = errData.message;
                } catch {}
                throw new Error(errorMsg);
            }

            if (!response.ok) {
                let errorMsg = `Analysis request failed (HTTP ${response.status})`;
                try {
                    const errData = await response.json();
                    errorMsg = errData?.error || errData?.message || errorMsg;
                } catch {
                    try {
                        const raw = await response.text();
                        if (raw) errorMsg += `: ${raw.slice(0, 300)}`;
                    } catch {}
                }
                throw new Error(errorMsg);
            }

            const result = await response.json();
            console.error(`[Tag-per-Track MCP] Analysis completed successfully via Studio API Key.`);
            return result.data;
        }

        // Priority 2: Web3 x402 Protocol Flow with viem account
        const account = privateKeyToAccount(resolvedAuth.privateKey as Hex);

        // 1. Initial Request (Triggers 402 Payment Required) - 15s timeout
        const triggerBody = fileUrl ? { fileUrl } : { fileName: localFileMeta?.filename };
        let initialResponse: Response;

        try {
            initialResponse = await fetch(targetUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(triggerBody),
                signal: AbortSignal.timeout(15_000)
            });
        } catch (networkError: any) {
            if (networkError.name === 'TimeoutError') {
                throw new Error(`Initial connection to ${targetUrl} timed out after 15 seconds. Please verify your internet connection or API status.`);
            }
            throw new Error(`Failed to reach Tag-per-Track API: ${networkError.message}`);
        }

        if (initialResponse.status === 400) {
            let errorMsg = 'Bad request';
            try {
                const error = await initialResponse.json();
                errorMsg = error.message || errorMsg;
            } catch {}
            throw new Error(`Request failed (HTTP 400): ${errorMsg}`);
        }

        if (initialResponse.status !== 402) {
            let errorDetail = '';
            try {
                const text = await initialResponse.text();
                if (text) errorDetail = `: ${text.slice(0, 300)}`;
            } catch {}
            throw new Error(`Expected HTTP 402 Payment Required from API, but received HTTP ${initialResponse.status}${errorDetail}`);
        }

        // 2. Extract x402 Payment Requirements
        const paymentRequiredHeader = initialResponse.headers.get("PAYMENT-REQUIRED");
        let requirements: X402Requirements;
        
        try {
            if (paymentRequiredHeader) {
                const decoded = typeof atob !== 'undefined' 
                    ? atob(paymentRequiredHeader) 
                    : Buffer.from(paymentRequiredHeader, 'base64').toString('utf-8');
                requirements = JSON.parse(decoded);
            } else {
                const errorData = await initialResponse.json();
                requirements = errorData.paymentRequirements;
            }
        } catch (parseError: any) {
            throw new Error(`Failed to parse x402 payment requirements from server: ${parseError.message}`);
        }

        if (!requirements) {
            throw new Error("Missing 'paymentRequirements' in the HTTP 402 response.");
        }

        // Handle x402 v2 structure where payment terms are in 'accepts' array
        const accept: X402PaymentAccept | undefined = requirements.accepts ? requirements.accepts[0] : (requirements as unknown as X402PaymentAccept);

        if (!accept || !accept.asset || !accept.payTo) {
            throw new Error("Incomplete payment terms in x402 response (missing asset or payTo address).");
        }

        // Security checks: pinned platform wallet recipient and approved USDC asset contract
        assertPinnedRecipient(accept.payTo);
        assertApprovedAsset(accept.asset);

        // 3. Enforce Financial Spending Cap & Security Guards
        const rawAmount = accept.amount || accept.maxAmountRequired;
        if (!rawAmount) {
            throw new Error("Missing payment amount in x402 terms.");
        }

        const requestedAmount = BigInt(rawAmount);
        assertWithinSpendingCap(requestedAmount);

        console.error(`[Tag-per-Track MCP] 402 Received. Payment authorized: ${(Number(requestedAmount) / 1_000_000).toFixed(2)} USDC to ${accept.payTo}. Preparing EIP-3009 signature...`);

        // 4. Construct EIP-3009 Message (TransferWithAuthorization)
        const randomBytes = crypto.getRandomValues(new Uint8Array(32));
        const nonce = `0x${Array.from(randomBytes).map(b => b.toString(16).padStart(2, '0')).join('')}`;
        const validBefore = Math.floor(Date.now() / 1000) + EIP3009_VALIDITY_SECONDS; // 5 minutes TTL

        // Determine chain ID from network requirement
        const chainId = accept.network.includes(':')
            ? parseInt(accept.network.split(':')[1], 10)
            : (accept.network === 'base-sepolia' ? 84532 : 8453);

        const domain = {
            name: accept.extra?.name || (accept.network.includes('sepolia') || accept.network.includes('84532') ? 'USDC' : 'USD Coin'),
            version: accept.extra?.version || '2',
            chainId: chainId,
            verifyingContract: accept.asset as Hex,
        } as const;

        const types = {
            TransferWithAuthorization: [
                { name: 'from', type: 'address' },
                { name: 'to', type: 'address' },
                { name: 'value', type: 'uint256' },
                { name: 'validAfter', type: 'uint256' },
                { name: 'validBefore', type: 'uint256' },
                { name: 'nonce', type: 'bytes32' },
            ],
        } as const;

        const message = {
            from: account.address,
            to: accept.payTo as Hex,
            value: requestedAmount,
            validAfter: BigInt(0),
            validBefore: BigInt(validBefore),
            nonce: nonce as Hex,
        };

        // 5. Sign the Authorization Message
        const signature = await account.signTypedData({
            domain,
            types,
            primaryType: 'TransferWithAuthorization',
            message,
        });

        // 6. Construct Payment Proof (x402 V2 structure aligned with standard)
        const paymentProof = JSON.stringify({
            x402Version: 2,
            accepted: accept,
            payload: {
                signature,
                authorization: {
                    from: message.from,
                    to: message.to,
                    value: message.value.toString(),
                    validAfter: message.validAfter.toString(),
                    validBefore: message.validBefore.toString(),
                    nonce: message.nonce,
                },
            },
            resource: requirements.resource || {
                url: targetUrl,
                description: extractLyrics
                    ? 'Tag-per-Track: Agentic-First Musical Audio Analysis API. Extracts BPM, Key, Mood, Genres, Instruments AND Lyrics from audio.'
                    : 'Tag-per-Track: Agentic-First Musical Audio Analysis API. Extracts BPM, Key, Mood, Genres and Instruments from audio.',
                mimeType: 'application/json',
            },
            extensions: requirements.extensions
        });

        console.error(`[Tag-per-Track MCP] Proof generated and signed. Submitting analysis request to ${targetUrl}...`);

        // 7. Secondary Call with PAYMENT-SIGNATURE header & deferred file read
        const headers: Record<string, string> = {
            'PAYMENT-SIGNATURE': paymentProof,
            'x-no-persist': '1',
        };

        let body: BodyInit;
        if (localFileMeta) {
            // Deferred read: only read into memory now that the payment challenge has succeeded
            const buffer = await fs.promises.readFile(localFileMeta.resolvedPath);
            const formData = new FormData();
            const blob = new Blob([buffer], { type: localFileMeta.mimeType });
            formData.append('file', blob, localFileMeta.filename);
            appendTrackHints(formData, trackHints);
            body = formData;
        } else {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify({ fileUrl, ...trackHints });
        }

        let finalResponse: Response;
        try {
            finalResponse = await fetch(targetUrl, {
                method: 'POST',
                headers,
                body,
                signal: AbortSignal.timeout(120_000) // 120s timeout for heavy audio/lyrics AI models
            });
        } catch (networkError: any) {
            if (networkError.name === 'TimeoutError') {
                throw new Error(`Audio analysis timed out after 120 seconds. The audio processing pipeline took longer than expected.`);
            }
            throw new Error(`Failed to transmit signed analysis request: ${networkError.message}`);
        }

        if (!finalResponse.ok) {
            let errorMsg = `Analysis failed after payment (HTTP ${finalResponse.status})`;
            try {
                const error = await finalResponse.json();
                errorMsg = error.message || errorMsg;
                console.error("[Tag-per-Track MCP] Detailed backend error:", JSON.stringify(error, null, 2));
            } catch {
                try {
                    const rawText = await finalResponse.text();
                    if (rawText) errorMsg += `: ${rawText.slice(0, 300)}`;
                } catch {}
            }
            throw new Error(errorMsg);
        }

        const result = await finalResponse.json();
        console.error(`[Tag-per-Track MCP] Analysis completed successfully.`);

        return result.data;
    } finally {
        if (localFileCleanup) {
            await localFileCleanup();
        }
    }
}

/**
 * Runs tasks with a maximum concurrency limit.
 */
export async function runWithConcurrency<T, R>(
    items: T[],
    limit: number,
    fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let currentIndex = 0;

    async function worker() {
        while (currentIndex < items.length) {
            const index = currentIndex++;
            results[index] = await fn(items[index], index);
        }
    }

    const workerCount = Math.min(Math.max(limit, 1), items.length);
    const workers = Array.from({ length: workerCount }, () => worker());
    await Promise.all(workers);
    return results;
}

/**
 * Analyzes multiple tracks in parallel with bounded concurrency.
 * Provides resilient, partial-success reporting via Promise.all execution.
 */
export async function analyzeAudioBatch(
    tracks: BatchTrackItem[],
    auth: AuthConfig | string,
    apiUrl: string,
    globalExtractLyrics: boolean = false,
    concurrency: number = 4,
    onItemDone?: (done: number, total: number, label: string, status: BatchTrackResult['status']) => void
): Promise<BatchAnalysisResponse> {
    const safeConcurrency = Math.min(Math.max(concurrency, 1), 5);

    console.error(`[Tag-per-Track MCP] Starting batch analysis of ${tracks.length} track(s) with concurrency ${safeConcurrency}...`);
    let haltReason: string | undefined;
    let doneCount = 0;
    const reportDone = (label: string, status: BatchTrackResult['status']) => {
        doneCount++;
        try {
            onItemDone?.(doneCount, tracks.length, label, status);
        } catch {
            // progress reporting must never break the batch
        }
    };

    const results = await runWithConcurrency(
        tracks,
        safeConcurrency,
        async (trackItem, index) => {
            const label = trackItem.filePath
                ? path.basename(trackItem.filePath)
                : (trackItem.fileUrl ? trackItem.fileUrl.split('/').pop() || trackItem.fileUrl : `Track #${index + 1}`);

            const extractLyrics = trackItem.extractLyrics !== undefined
                ? trackItem.extractLyrics
                : globalExtractLyrics;

            if (haltReason) {
                reportDone(label, 'skipped');
                return {
                    track: label,
                    filePath: trackItem.filePath,
                    fileUrl: trackItem.fileUrl,
                    extractLyrics,
                    status: 'skipped' as const,
                    error: `Not analyzed: ${haltReason}`
                };
            }

            try {
                const data = await analyzeAudio(
                    {
                        filePath: trackItem.filePath,
                        fileUrl: trackItem.fileUrl,
                        artist: trackItem.artist,
                        trackTitle: trackItem.trackTitle,
                        audioType: trackItem.audioType,
                    },
                    auth,
                    apiUrl,
                    extractLyrics
                );
                reportDone(label, 'success');
                return {
                    track: label,
                    filePath: trackItem.filePath,
                    fileUrl: trackItem.fileUrl,
                    extractLyrics,
                    status: 'success' as const,
                    data
                };
            } catch (err: any) {
                console.error(`[Tag-per-Track MCP] Batch item failed (${label}):`, err.message);
                const message = err.message || String(err);
                if (!haltReason && isAccountLevelFailure(message)) {
                    haltReason = message;
                    console.error(`[Tag-per-Track MCP] Batch halted: ${message}`);
                }
                reportDone(label, 'error');
                return {
                    track: label,
                    filePath: trackItem.filePath,
                    fileUrl: trackItem.fileUrl,
                    extractLyrics,
                    status: 'error' as const,
                    error: err.message || String(err)
                };
            }
        }
    );

    const successful = results.filter(r => r.status === 'success').length;
    const failed = results.filter(r => r.status === 'error').length;
    const skipped = results.filter(r => r.status === 'skipped').length;

    console.error(`[Tag-per-Track MCP] Batch completed: ${successful} succeeded, ${failed} failed, ${skipped} skipped.`);

    return {
        totalTracks: tracks.length,
        successful,
        failed,
        skipped,
        haltReason,
        concurrency: safeConcurrency,
        results
    };
}
