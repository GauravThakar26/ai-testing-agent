import { readFile } from 'node:fs/promises';
import path from 'node:path';

export interface AgentInstructions {
  planner: string;
  executor: string;
  verifier: string;
}

export async function loadAgentInstructions(testSpecification: string): Promise<AgentInstructions> {
  const instructionsDirectory = path.resolve('agent-instructions');
  const [planner, executor, verifier] = await Promise.all([
    readFile(path.join(instructionsDirectory, 'planner.md'), 'utf8'),
    readFile(path.join(instructionsDirectory, 'executor.md'), 'utf8'),
    readFile(path.join(instructionsDirectory, 'verifier.md'), 'utf8'),
  ]);
  const requiresAuthentication = /\{\{env:[A-Za-z_][A-Za-z0-9_]*\}\}/.test(testSpecification);

  if (!requiresAuthentication) {
    return {
      planner: planner.trim(),
      executor: executor.trim(),
      verifier: verifier.trim(),
    };
  }

  const skillFile = await readFile(
    path.join(instructionsDirectory, 'skills', 'authenticated-testing', 'SKILL.md'),
    'utf8'
  );
  const skill = skillFile.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
  return {
    planner: planner.trim(),
    executor: `${executor.trim()}\n${skill}`,
    verifier: `${verifier.trim()}\n${skill}`,
  };
}
