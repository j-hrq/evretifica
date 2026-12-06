import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  detectarPythonSistema,
  extrairVersaoPython3,
  obterPythonVenv,
  venvPossuiPip,
} from "./cli.mjs";

test("extrairVersaoPython3 extrai versão minor do Python 3", () => {
  assert.equal(extrairVersaoPython3("Python 3.12.3\n"), 12);
  assert.equal(extrairVersaoPython3("Python 3.10.14\n"), 10);
  assert.equal(extrairVersaoPython3("Python 2.7.18\n"), null);
  assert.equal(extrairVersaoPython3(""), null);
});

test("detectarPythonSistema ignora Python < 3.12 e escolhe python3.12 no Linux", () => {
  const spawnMock = (cmd, args) => {
    if (cmd === "python3" && args[0] === "--version") {
      return { status: 0, stdout: "Python 3.10.12\n", stderr: "" };
    }
    if (cmd === "python3.12" && args[0] === "--version") {
      return { status: 0, stdout: "Python 3.12.3\n", stderr: "" };
    }
    return { status: 1, stdout: "", stderr: "" };
  };

  assert.deepEqual(detectarPythonSistema(false, spawnMock), {
    cmd: "python3.12",
    prefixArgs: [],
  });
});

test("detectarPythonSistema suporta py -3.12 no Windows", () => {
  const spawnMock = (cmd, args) => {
    if (cmd === "py" && args[0] === "-3.12") {
      return { status: 0, stdout: "Python 3.12.4\n", stderr: "" };
    }
    return { status: 1, stdout: "", stderr: "" };
  };

  assert.deepEqual(detectarPythonSistema(true, spawnMock), {
    cmd: "py",
    prefixArgs: ["-3.12"],
  });
});

test("obterPythonVenv prefere bin/python3 quando existir no POSIX", () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "cli-venv-test-"));
  try {
    const binDir = path.join(tmpDir, "bin");
    mkdirSync(binDir, { recursive: true });

    assert.equal(obterPythonVenv(tmpDir, false), path.join(binDir, "python"));

    const python3Path = path.join(binDir, "python3");
    writeFileSync(python3Path, "");
    assert.equal(obterPythonVenv(tmpDir, false), python3Path);
    assert.equal(
      obterPythonVenv(tmpDir, true),
      path.join(tmpDir, "Scripts", "python.exe"),
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("venvPossuiPip detecta venv ausente, incompleto e válido", () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "cli-pip-test-"));
  try {
    const fakePython = path.join(tmpDir, "python3");

    assert.equal(venvPossuiPip(fakePython, tmpDir), false);

    writeFileSync(fakePython, "");
    assert.equal(
      venvPossuiPip(fakePython, tmpDir, () => ({ status: 1, stdout: "", stderr: "No module named pip" })),
      false,
    );
    assert.equal(
      venvPossuiPip(fakePython, tmpDir, () => ({ status: 0, stdout: "pip 24.0", stderr: "" })),
      true,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
