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

/** The jump host folder lends a host with this alias and host name; "" when there is none or the
 *  host is that jump host itself. */
export function folderJumpFor(jumps: Record<string, string>, folder: string, alias: string, hostName: string): string {
	const jump = (folder.trim() && jumps[folder.trim()]) || "";
	if (!jump) return "";
	const name = jumpHostName(jump).toLowerCase();
	if (name === alias.trim().toLowerCase() || name === hostName.trim().toLowerCase()) return "";
	return jump;
}
