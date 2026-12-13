import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Validator for the JSON Schema subset the KB specs use (agent/kb/spec/*.json): type, enum, const, required,
 * properties, additionalProperties, patternProperties, items, minItems, minLength, pattern, minimum and local
 * $ref (#/$defs/...). Returns a list of "path: problem" strings; empty means valid.
 */
export function validate(schema, value) {
  const errors = [];
  const root = schema;
  const resolve = (s) => {
    if (!s.$ref) return s;
    const target = s.$ref.replace(/^#\//, "").split("/").reduce((o, k) => o?.[k], root);
    if (!target) throw new Error(`$ref não resolvido: ${s.$ref}`);
    return resolve(target);
  };
  const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
  const fits = (t, v) => t === typeOf(v) || (t === "number" && typeof v === "number");

  const check = (s, v, at) => {
    s = resolve(s);
    if (s.type) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      if (!types.some((t) => fits(t, v))) { errors.push(`${at}: esperado ${types.join("|")}, veio ${typeOf(v)}`); return; }
    }
    if (s.const !== undefined && v !== s.const) errors.push(`${at}: deve ser ${JSON.stringify(s.const)}`);
    if (s.enum && !s.enum.includes(v)) errors.push(`${at}: "${v}" não é um de ${s.enum.join(", ")}`);
    if (typeof v === "string") {
      if (s.minLength !== undefined && v.length < s.minLength) errors.push(`${at}: vazio ou curto demais`);
      if (s.pattern && !new RegExp(s.pattern, "u").test(v)) errors.push(`${at}: "${v}" não segue ${s.pattern}`);
    }
    if (typeof v === "number" && s.minimum !== undefined && v < s.minimum) errors.push(`${at}: menor que ${s.minimum}`);
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < s.minItems) errors.push(`${at}: precisa de ao menos ${s.minItems} item(ns)`);
      if (s.items) v.forEach((item, i) => check(s.items, item, `${at}[${i}]`));
    }
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const k of s.required || []) if (!(k in v)) errors.push(`${at}: falta "${k}"`);
      for (const [k, item] of Object.entries(v)) {
        const where = `${at}.${k}`;
        if (s.properties?.[k]) { check(s.properties[k], item, where); continue; }
        const pattern = Object.entries(s.patternProperties || {}).find(([re]) => new RegExp(re, "u").test(k));
        if (pattern) { check(pattern[1], item, where); continue; }
        if (s.additionalProperties === false) errors.push(`${where}: campo não previsto`);
        else if (s.additionalProperties && typeof s.additionalProperties === "object") check(s.additionalProperties, item, where);
      }
    }
  };
  check(schema, value, "$");
  return errors;
}

export const SPEC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../kb/spec");

/** Loads a spec shipped with the agent: "schema" | "recipe" | "template" (version 1). */
export function loadSpec(name) {
  return JSON.parse(fs.readFileSync(path.join(SPEC_DIR, `${name}.v1.json`), "utf8"));
}
