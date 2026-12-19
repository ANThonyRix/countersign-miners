import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const YAML_DIR = path.join(ROOT, "yamls");

const ALLOWED_ROOT_KEYS = new Set([
  "version", "kind", "id", "slug", "protocol", "name", "description", "base_url",
  "docs", "auth", "limitations", "errors", "endpoints", "input_schema", "output_schema",
  "semantics", "intent_mapping", "on_chain", "polling", "cache_ttl_sec",
  "rate_limit_per_sec", "circuit_threshold", "circuit_cooldown_seconds",
]);

const ALLOWED_ENDPOINT_KEYS = new Set([
  "path", "external_path", "method", "description", "intents", "params",
  "param_map", "endpoint_base_url", "multipart_fields", "headers", "body_template",
]);

const ALLOWED_AUTH_KEYS = new Set(["type", "env_var", "header_name", "value_prefix", "inject"]);
const ALLOWED_SIGNAL_KEYS = new Set(["label_field", "confidence_field", "reason_field"]);

export interface YamlCheckResult {
  file: string;
  slug: string;
  sha256: string;
  url: string;
  intents: string[];
  errors: string[];
}

export function validateMinerYaml(filePath: string): YamlCheckResult {
  const raw = readFileSync(filePath);
  const sha256 = "0x" + createHash("sha256").update(raw).digest("hex");
  const errors: string[] = [];
  const doc = yaml.load(raw.toString("utf8")) as Record<string, unknown>;

  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return { file: path.basename(filePath), slug: "", sha256, url: "", intents: [], errors: ["YAML root must be a mapping"] };
  }

  for (const key of Object.keys(doc)) {
    if (!ALLOWED_ROOT_KEYS.has(key)) errors.push(`Unknown root key: ${key}`);
  }
  for (const req of ["version", "kind", "slug", "name", "base_url"]) {
    if (!doc[req]) errors.push(`Missing required root key: ${req}`);
  }
  if (doc.version !== "1") errors.push(`version must be "1"`);

  const slug = String(doc.slug ?? "");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !/[a-z]/.test(slug)) {
    errors.push(`Invalid slug "${slug}"`);
  }

  if (doc.auth && typeof doc.auth === "object") {
    for (const k of Object.keys(doc.auth as Record<string, unknown>)) {
      if (!ALLOWED_AUTH_KEYS.has(k)) errors.push(`Unknown auth key: ${k}`);
    }
  }

  const semantics = doc.semantics as { supported_intents?: string[]; signal_mapping?: Record<string, unknown> } | undefined;
  const supportedIntents = semantics?.supported_intents ?? [];
  if (supportedIntents.length === 0) errors.push("semantics.supported_intents must not be empty");
  if (semantics?.signal_mapping) {
    for (const k of Object.keys(semantics.signal_mapping)) {
      if (!ALLOWED_SIGNAL_KEYS.has(k)) errors.push(`Unknown signal_mapping key: ${k}`);
    }
  }

  const endpoints = (doc.endpoints ?? []) as Array<Record<string, unknown>>;
  if (!Array.isArray(endpoints) || endpoints.length === 0) errors.push("endpoints must not be empty");
  const endpointIntents = new Set<string>();
  const endpointPaths = new Set<string>();
  for (const ep of endpoints) {
    for (const k of Object.keys(ep)) {
      if (!ALLOWED_ENDPOINT_KEYS.has(k)) errors.push(`Unknown endpoint key: ${k}`);
    }
    if (!ep.description) errors.push(`Endpoint ${String(ep.path)} missing description`);
    const intents = ep.intents as string[] | undefined;
    if (!intents || intents.length === 0) errors.push(`Endpoint ${String(ep.path)} missing intents`);
    for (const intent of intents ?? []) {
      endpointIntents.add(intent);
      if (!supportedIntents.includes(intent)) errors.push(`Endpoint intent ${intent} not in supported_intents`);
    }
    if (typeof ep.path === "string") endpointPaths.add(ep.path);
  }
  for (const intent of supportedIntents) {
    if (!endpointIntents.has(intent)) errors.push(`Supported intent ${intent} not declared on any endpoint`);
  }

  if (doc.intent_mapping && typeof doc.intent_mapping === "object") {
    for (const [intent, cfg] of Object.entries(doc.intent_mapping as Record<string, { endpoint?: string }>)) {
      if (!supportedIntents.includes(intent)) errors.push(`intent_mapping key ${intent} not in supported_intents`);
      if (!cfg.endpoint || !endpointPaths.has(cfg.endpoint)) {
        errors.push(`intent_mapping.${intent}.endpoint "${cfg.endpoint}" does not match any endpoint path`);
      }
    }
  }

  const baseUrl = String(doc.base_url ?? "").replace(/\/$/, "");
  return {
    file: path.basename(filePath),
    slug,
    sha256,
    url: `${baseUrl}/miners/${slug}.yaml`,
    intents: supportedIntents,
    errors,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = readdirSync(YAML_DIR).filter((f) => f.endsWith(".yaml")).sort();
  let failed = false;
  for (const f of files) {
    const res = validateMinerYaml(path.join(YAML_DIR, f));
    console.log(`${res.slug} (${res.file})`);
    console.log(`  URL    : ${res.url}`);
    console.log(`  SHA256 : ${res.sha256}`);
    console.log(`  Intents: ${res.intents.join(", ")}`);
    if (res.errors.length > 0) {
      failed = true;
      for (const e of res.errors) console.error(`  ERROR  : ${e}`);
    } else {
      console.log(`  Status : VALID`);
    }
  }
  if (failed) process.exit(1);
}
