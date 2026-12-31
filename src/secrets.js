/*
	What isn't shown to a model, and can't be opened in the page, also if git doesn't ignore it.
*/

const NAMES = /(?:^|\/)(?:\.env[^/]*|\.envrc|\.npmrc|\.yarnrc[^/]*|\.netrc|\.pypirc|\.htpasswd|id_(?:rsa|dsa|ecdsa|ed25519)[^/]*|[^/]+\.(?:pem|key|p12|pfx|jks|keystore|asc|gpg))$/i;
const WORDS = /(?:secret|credential|passw(?:or)?d|service[-_]?account)[^/]*$/i, CODE = /\.(?:[mc]?[jt]sx?|md|markdown|css|scss|less|html?|vue|svelte|py|php|rb|go|rs|java|svg)$/i; // PasswordField.tsx has none

export const isSecretFile = path => NAMES.test(path) && !/\.env\.(?:example|sample|template)$/i.test(path) || WORDS.test(path) && !CODE.test(path);

export const withoutSecrets = code => code
	.replace(/\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|glpat|npm|xox[a-z]|AKIA|AIza|eyJ)[-_\w]{16,}(?:\.[-_\w]+)*/g, "…")
	.replace(/((?:api[-_]?key|secret|token|password|passwd|private[-_]?key)["']?\s*[:=]\s*["'`])[^"'`\s$]{12,}(?=["'`])/gi, "$1…");
