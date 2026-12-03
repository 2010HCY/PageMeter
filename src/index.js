function getAllowedOrigins(env) {
    const configured = env.CORS;
    if (typeof configured !== "string" || !configured.trim()) return ["*"];
    return configured.split(/[,\s]+/).filter(Boolean);
}

function isAllowedOrigin(origin, allowedOrigins) {
    if (!origin) return false;

    let originUrl;
    try {
        originUrl = new URL(origin);
    } catch {
        return false;
    }

    if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") return false;

    for (const configuredOrigin of allowedOrigins) {
        if (configuredOrigin === "*") return true;

        const schemeMatch = configuredOrigin.match(/^(https?):\/\//i);
        const scheme = schemeMatch ? `${schemeMatch[1].toLowerCase()}:` : null;
        const hostPattern = configuredOrigin
            .replace(/^https?:\/\//i, "")
            .replace(/\/.*$/, "")
            .toLowerCase();
        const wildcard = hostPattern.startsWith("*.");
        const allowedHost = wildcard ? hostPattern.slice(2) : hostPattern;
        const [allowedHostname, allowedPort] = allowedHost.split(":");

        if (scheme && originUrl.protocol !== scheme) continue;
        if (allowedPort && originUrl.port !== allowedPort) continue;
        if (wildcard) {
            if (originUrl.hostname === allowedHostname || originUrl.hostname.endsWith(`.${allowedHostname}`)) return true;
        } else if (originUrl.hostname === allowedHostname) {
            return true;
        }
    }
    return false;
}

function getCorsHeaders(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = {
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, X-Requested-With, X-Target, Authorization, Accept",
        "Vary": "Origin"
    };
    if (isAllowedOrigin(origin, getAllowedOrigins(env))) {
        headers["Access-Control-Allow-Origin"] = origin;
    }
    return headers;
}

function extractDomain(urlStr) {
    const unescaped = decodeURIComponent(urlStr);
    const match = unescaped.match(/(?:https?:\/\/)?([^/]+)/i);
    return match ? match[1] : "";
}

function jsonResponse(data, status = 200, headers = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json", ...headers }
    });
}

async function getStatistics(env, target, domain) {
    const resP = await env.DB.prepare(
        "SELECT VisitCount, VisitorCount, Url FROM Post WHERE Url = ?"
    ).bind(target).first();

    const resS = await env.DB.prepare(
        "SELECT VisitCount, VisitorCount FROM Site WHERE Domain = ?"
    ).bind(domain).first();

    const page = resP || { VisitCount: 0, VisitorCount: 0 };
    const site = resS || { VisitCount: 0, VisitorCount: 0 };
    if (page.Url) page.Url = encodeURIComponent(page.Url);

    return { Page: page, Site: site };
}

async function getLikes(env, url, domain, corsHeaders) {
    const pageLikes = await env.DB.prepare(
        "SELECT Likes FROM Likes WHERE Url = ?"
    ).bind(url).first();

    const siteLikes = await env.DB.prepare(
        "SELECT Likes FROM Site WHERE Domain = ?"
    ).bind(domain).first();

    if (!pageLikes) {
        await env.DB.prepare(
            "INSERT OR IGNORE INTO Likes (Url, Likes) VALUES (?, 0)"
        ).bind(url).run();
    }

    return jsonResponse({
        Url: encodeURIComponent(url),
        PageLikes: pageLikes ? Number(pageLikes.Likes) : 0,
        SiteLikes: siteLikes ? Number(siteLikes.Likes) : 0
    }, 200, corsHeaders);
}

export default {
    async fetch(request, env, ctx) {
        const corsHeaders = getCorsHeaders(request, env);

        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: corsHeaders });
        }

        const urlObj = new URL(request.url);
        const hasLikes = urlObj.pathname === (env.LikeAPI || "/api/like");
        const hasVisitor = urlObj.pathname === (env.VisitorCountAPI || "/api/visitor-count");

        if ((!hasLikes && !hasVisitor) || (hasLikes && hasVisitor)) {
            return new Response("?", { status: 200, headers: corsHeaders });
        }

        let body = {};

        if (request.method === "POST") {
            try {
                body = await request.json();
            } catch {
                return jsonResponse({ error: "无效JSON" }, 400, corsHeaders);
            }
        }

        try {
            if (hasLikes) {
                const urlInput = body.Url || urlObj.searchParams.get("url") || "";
                const addVal = Number.parseInt(body.Add || urlObj.searchParams.get("add") || 0, 10);

                if (!urlInput) {
                    return jsonResponse({ error: "参数Url缺失" }, 400, corsHeaders);
                }

                const url = decodeURIComponent(urlInput);
                const domain = extractDomain(url);

                if (request.method === "GET") {
                    return await getLikes(env, url, domain, corsHeaders);
                }

                if (request.method === "POST") {
                    const row = await env.DB.prepare(
                        "SELECT Likes FROM Likes WHERE Url = ?"
                    ).bind(url).first();
                    let currentLikes = row ? Number(row.Likes) : 0;

                    if (addVal > 0) {
                        currentLikes += addVal;
                    } else if (addVal < 0) {
                        currentLikes = Math.max(0, currentLikes + addVal);
                    }

                    const statements = [
                        env.DB.prepare(
                            `INSERT INTO Likes (Url, Likes) VALUES (?, ?)
                             ON CONFLICT(Url) DO UPDATE SET Likes = ?`
                        ).bind(url, currentLikes, currentLikes)
                    ];

                    if (addVal > 0) {
                        statements.push(
                            env.DB.prepare(
                                `INSERT INTO Site (Domain, VisitCount, VisitorCount, Likes) VALUES (?, 0, 0, ?)
                                 ON CONFLICT(Domain) DO UPDATE SET Likes = Likes + ?`
                            ).bind(domain, addVal, addVal)
                        );
                    } else if (addVal < 0) {
                        statements.push(
                            env.DB.prepare(
                                "UPDATE Site SET Likes = MAX(Likes + ?, 0) WHERE Domain = ?"
                            ).bind(addVal, domain)
                        );
                    }

                    await env.DB.batch(statements);
                    return jsonResponse({ likes: currentLikes }, 200, corsHeaders);
                }
            }

            if (!hasVisitor) {
                return new Response("?", { status: 200, headers: corsHeaders });
            }

            const targetInput =
                body.Target ||
                urlObj.searchParams.get("target") ||
                request.headers.get("X-Target") ||
                "";

            const isPageNew = body.NewVisitor ? 1 : (urlObj.searchParams.get("newvisitor") ? 1 : 0);
            const isSiteNew = body.NewSiteVisitor ? 1 : 0;

            if (!targetInput) {
                return jsonResponse({ error: "缺少参数" }, 400, corsHeaders);
            }

            const targetCn = decodeURIComponent(targetInput);
            const domain = extractDomain(targetCn);

            if (request.method === "POST") {
                const q1 = env.DB.prepare(
                    `INSERT INTO Post (Url, VisitCount, VisitorCount) VALUES (?, 1, ?)
                     ON CONFLICT(Url) DO UPDATE SET
                     VisitCount = VisitCount + 1,
                     VisitorCount = VisitorCount + ?`
                ).bind(targetCn, isPageNew, isPageNew);

                const q2 = env.DB.prepare(
                    `INSERT INTO Site (Domain, VisitCount, VisitorCount) VALUES (?, 1, ?)
                    ON CONFLICT(Domain) DO UPDATE SET
                    VisitCount = VisitCount + 1,
                    VisitorCount = VisitorCount + ?`
                ).bind(domain, isSiteNew, isSiteNew);

                await env.DB.batch([q1, q2]);

                return jsonResponse(await getStatistics(env, targetCn, domain), 200, corsHeaders);
            }

            else if (request.method === "GET") {
                return jsonResponse(await getStatistics(env, targetCn, domain), 200, corsHeaders);
            }

        } catch (err) {
            return jsonResponse({ error: "?" }, 500, corsHeaders);
        }

        return new Response("?", { status: 200, headers: corsHeaders });
    }
};
