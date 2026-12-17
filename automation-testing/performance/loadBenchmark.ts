import fs from "node:fs";
import path from "node:path";
import autocannon from "autocannon";

export interface BenchmarkTargetResult {
  endpoint: string;
  requestsPerSecMean: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
  latencyP99Ms: number;
  non2xx: number;
  errors: number;
  totalRequests: number;
}

export async function runAutocannonSuite(params: {
  apiBaseUrl: string;
  cookieHeader: string;
  outJsonPath?: string;
  durationSec?: number;
  connections?: number;
}): Promise<BenchmarkTargetResult[]> {
  const duration = params.durationSec ?? 4;
  const connections = params.connections ?? 8;
  const targets = ["/api/health", "/api/dashboard", "/api/cars", "/api/system"];
  const results: BenchmarkTargetResult[] = [];

  for (const endpoint of targets) {
    const res = await autocannon({
      url: `${params.apiBaseUrl}${endpoint}`,
      connections,
      duration,
      headers: {
        cookie: params.cookieHeader,
      },
    });
    results.push({
      endpoint,
      requestsPerSecMean: Number(res.requests.average.toFixed(2)),
      latencyP50Ms: res.latency.p50,
      latencyP95Ms: res.latency.p97_5 ?? res.latency.p99,
      latencyP99Ms: res.latency.p99,
      non2xx: res.non2xx,
      errors: res.errors,
      totalRequests: res.requests.total,
    });
  }

  if (params.outJsonPath) {
    fs.mkdirSync(path.dirname(params.outJsonPath), { recursive: true });
    fs.writeFileSync(
      params.outJsonPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          note: "Local MacBook Air M2 dev benchmark (not production guarantee)",
          durationSec: duration,
          connections,
          results,
        },
        null,
        2,
      ),
    );
  }
  return results;
}
