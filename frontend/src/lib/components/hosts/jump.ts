// Which jump host a host goes through, the way hop's store decides it (Host.EffectiveProxyJump).

/** The host part of a ProxyJump value: the first hop of a chain, without user or port. */
export function jumpHostName(v: string): string {
	v = v.trim().split(",")[0];
	v = v.slice(v.lastIndexOf("@") + 1);
	if (v.startsWith("[")) {
		const end = v.indexOf("]");
		return end >= 0 ? v.slice(1, end) : v;
	}
	const i = v.lastIndexOf(":");
	if (i >= 0 && !v.slice(0, i).includes(":")) v = v.slice(0, i);
	return v;
}

/** folder's own jump host, "" for none. Own keys only: a folder named "constructor" must not
 *  find Object.prototype's. */
export function folderJump(jumps: Record<string, string>, folder: string): string {
	const key = folder.trim();
	return (key && Object.hasOwn(jumps, key) && jumps[key]) || "";
}

/** The jump host folder lends a host with this alias and host name; "" when there is none or the
 *  host is that jump host itself. */
export function folderJumpFor(jumps: Record<string, string>, folder: string, alias: string, hostName: string): string {
	const jump = folderJump(jumps, folder);
	if (!jump) return "";
	const name = jumpHostName(jump).toLowerCase();
	if (name === alias.trim().toLowerCase() || name === hostName.trim().toLowerCase()) return "";
	return jump;
}

/** One [user@]host[:port], as hop's store.ValidateJump accepts it: nothing ssh would read as a
 *  comment, quote, option or second hop, since the value lands in a file ~/.ssh/config includes. */
const JUMP = /^(?:[A-Za-z0-9._][A-Za-z0-9._+-]*@)?(?:[A-Za-z0-9_][A-Za-z0-9._-]*|\[[0-9A-Fa-f:.%A-Za-z]+\])(?::[0-9]{1,5})?$/;

/** Why v can't be a folder's jump host, or "" when it can (blank and "none" clear it). */
export function jumpProblem(v: string): string {
	v = v.trim();
	if (v === "" || v.toLowerCase() === "none") return "";
	if (v.includes(",")) return "One jump host, not a chain";
	if (!JUMP.test(v)) return "Use host, user@host or host:port";
	return "";
}
