// @vitest-environment node
// Runs the release script against throwaway repositories, each with its own local "github" remote.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(import.meta.dirname, "release-version.sh");
let base: string;
let repo: string;
let extension: string;

const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
const release = () => spawnSync("sh", [SCRIPT], { cwd: extension, encoding: "utf8" });
const version = () => JSON.parse(readFileSync(path.join(extension, "package.json"), "utf8")).version;
function commit(message: string, file = "ai-extension/code.ts") {
    appendFileSync(path.join(repo, file), "x\n");
    git("add", "-A");
    git("commit", "-qm", message);
}
function mergeRelease(branch: string) {
    git("checkout", "-q", "main");
    git("merge", "-q", "--no-ff", "-m", "Merge pull request", branch);
}

beforeEach(() => {
    base = mkdtempSync(path.join(tmpdir(), "release-"));
    repo = path.join(base, "repo");
    extension = path.join(repo, "ai-extension");
    mkdirSync(extension, { recursive: true });
    execFileSync("git", ["init", "-q", "--bare", path.join(base, "remote.git")]);
    git("init", "-q", "-b", "main");
    git("config", "user.name", "t");
    git("config", "user.email", "t@example.com");
    git("remote", "add", "github", path.join(base, "remote.git"));
    writeFileSync(path.join(extension, "package.json"), '{\n  "name": "x",\n  "version": "1.1.0"\n}\n');
    git("add", "-A");
    git("commit", "-qm", "config: start");
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe("release-version.sh", () => {
    it.each([
        ["bugfix: a", "1.1.1"],
        ["docs: a", "1.1.1"],
        ["feat: a", "1.2.0"],
        ["Feature: a", "1.2.0"],
        ["breaking: a", "2.0.0"],
    ])("releases '%s' as %s on a pushed release branch", (message, expected) => {
        commit(message);
        const main = git("rev-parse", "main");

        expect(release().status).toBe(0);
        expect(version()).toBe(expected);
        expect(git("branch", "--show-current")).toBe(`release/extension-${expected}`);
        expect(git("log", "-1", "--format=%s")).toBe(`config: release the Chrome extension ${expected}`);
        expect(git("rev-parse", "main")).toBe(main);
        expect(git("ls-remote", "github")).toContain(`refs/heads/release/extension-${expected}`);
        expect(git("ls-remote", "github")).toContain("refs/tags/extension/current");
        expect(git("status", "--porcelain")).toBe("");
    });

    it("takes the biggest level of all new commits", () => {
        commit("feat: a");
        commit("bugfix: b");

        release();
        expect(version()).toBe("1.2.0");
    });

    it("does not bump again when nothing changed since the last release", () => {
        commit("feat: a");
        release();
        mergeRelease("release/extension-1.2.0");

        expect(release().status).toBe(0);
        expect(version()).toBe("1.2.0");
        expect(git("branch", "--show-current")).toBe("main");
    });

    it("counts only the commits after the last release", () => {
        commit("feat: a");
        release();
        mergeRelease("release/extension-1.2.0");
        commit("bugfix: b");

        release();
        expect(version()).toBe("1.2.1");
    });

    it("ignores commits outside the extension", () => {
        commit("feat: elsewhere", "other.ts");

        expect(release().status).toBe(0);
        expect(version()).toBe("1.1.0");
    });

    it("leaves other branches alone and lets the build go on", () => {
        git("checkout", "-q", "-b", "feat/x");
        commit("feat: a");

        const result = release();
        expect(result.status).toBe(0);
        expect(result.stdout).toContain("not on main");
        expect(version()).toBe("1.1.0");
    });

    it("stops when the extension has uncommitted changes", () => {
        commit("feat: a");
        writeFileSync(path.join(extension, "new.ts"), "x");

        const result = release();
        expect(result.status).toBe(1);
        expect(result.stderr).toContain("uncommitted");
    });

    it("warns and lets the build go on while the last release branch is not merged", () => {
        commit("feat: a");
        release();
        git("checkout", "-q", "main");

        const result = release();
        expect(result.status).toBe(0);
        expect(result.stderr).toContain("merge release/extension-1.2.0");
        expect(version()).toBe("1.1.0");
        expect(git("branch", "--show-current")).toBe("main");
    });
});
