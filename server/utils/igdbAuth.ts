import { getEnvValue } from './envUtils';
import { getTokenValue, setTokenValue } from './tokenStore';

const DEFAULT_TWITCH_AUTH_URL = 'https://id.twitch.tv/oauth2/token';
const DEFAULT_IGDB_API_BASE_URL = 'https://api.igdb.com/v4';
const EXPIRY_SAFETY_WINDOW_MS = 60 * 60 * 1000;

let refreshPromise: Promise<string | null> | null = null;

function getIgdbClientId(): string | null {
	return process.env.IGDB_CLIENT_ID || getEnvValue('IGDB_CLIENT_ID');
}

function getIgdbClientSecret(): string | null {
	return process.env.IGDB_CLIENT_SECRET || getEnvValue('IGDB_CLIENT_SECRET');
}

export function getIgdbApiBaseUrl(): string {
	return process.env.IGDB_API_BASE_URL || getEnvValue('IGDB_API_BASE_URL') || DEFAULT_IGDB_API_BASE_URL;
}

function getTwitchAuthUrl(): string {
	const configured = process.env.IGDB_TWITCH_AUTH_URL || getEnvValue('IGDB_TWITCH_AUTH_URL');

	if (!configured) {
		return DEFAULT_TWITCH_AUTH_URL;
	}

	try {
		const url = new URL(configured);
		return `${url.origin}${url.pathname}`;
	} catch {
		return DEFAULT_TWITCH_AUTH_URL;
	}
}

function computeExpiresAt(expiresInSeconds?: number): number {
	const rawExpiresInMs = Math.max((expiresInSeconds || 0) * 1000, 0);
	const safeExpiresInMs =
		rawExpiresInMs > EXPIRY_SAFETY_WINDOW_MS
			? rawExpiresInMs - EXPIRY_SAFETY_WINDOW_MS
			: rawExpiresInMs;

	return Date.now() + safeExpiresInMs;
}

async function needsRefresh(forceRefresh = false): Promise<boolean> {
	if (forceRefresh) {
		return true;
	}

	const token = await getTokenValue('IGDB_TOKEN');
	if (!token) {
		return true;
	}

	const expiresAtStr = await getTokenValue('IGDB_TOKEN_EXPIRES_AT');
	if (!expiresAtStr) {
		return true;
	}

	const expiresAt = Number(expiresAtStr);
	if (!Number.isFinite(expiresAt)) {
		return true;
	}

	return Date.now() >= expiresAt;
}

export async function refreshIgdbToken(forceRefresh = false): Promise<string | null> {
	if (!(await needsRefresh(forceRefresh))) {
		return getTokenValue('IGDB_TOKEN');
	}

	if (refreshPromise) {
		return refreshPromise;
	}

	refreshPromise = (async () => {
		const clientId = getIgdbClientId();
		const clientSecret = getIgdbClientSecret();

		if (!clientId || !clientSecret) {
			console.error('IGDB token refresh skipped: missing IGDB_CLIENT_ID or IGDB_CLIENT_SECRET.');
			return null;
		}

		const body = new URLSearchParams({
			client_id: clientId,
			client_secret: clientSecret,
			grant_type: 'client_credentials',
		});

		const response = await fetch(getTwitchAuthUrl(), {
			method: 'POST',
			headers: {
				'Content-Type': 'application/x-www-form-urlencoded',
			},
			body,
		});

		if (!response.ok) {
			const errorBody = await response.text();
			console.error(`IGDB token refresh failed with status ${response.status}.`, errorBody);
			return null;
		}

		const jsonRsp = await response.json();
		const accessToken = jsonRsp?.access_token;

		if (!accessToken) {
			console.error('IGDB token refresh failed: Twitch response did not include access_token.');
			return null;
		}

		const todayStr = new Date().toISOString().split('T')[0];
		const expiresAt = computeExpiresAt(jsonRsp?.expires_in);

		await setTokenValue('IGDB_TOKEN', accessToken);
		await setTokenValue('IGDB_TOKEN_REFRESHED_DATE', todayStr);
		await setTokenValue('IGDB_TOKEN_EXPIRES_AT', String(expiresAt));

		return accessToken;
	})().finally(() => {
		refreshPromise = null;
	});

	return refreshPromise;
}

export async function getValidIgdbToken(): Promise<string | null> {
	if (await needsRefresh(false)) {
		return refreshIgdbToken(false);
	}

	return getTokenValue('IGDB_TOKEN');
}
