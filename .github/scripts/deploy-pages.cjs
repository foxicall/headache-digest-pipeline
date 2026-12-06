"use strict";

const { setTimeout: delay } = require("node:timers/promises");

const terminalFailures = new Set([
  "deployment_failed",
  "deployment_content_failed",
  "deployment_cancelled",
  "deployment_lost",
]);

module.exports = async function deployPages({ github, context, core, artifactId }) {
  if (!/^\d+$/.test(artifactId ?? "") || Number(artifactId) <= 0) {
    throw new Error("GitHub Pages upload did not provide a valid artifact ID.");
  }

  const idToken = await core.getIDToken();
  let deployment;
  try {
    ({ data: deployment } = await github.request("POST /repos/{owner}/{repo}/pages/deployments", {
      ...context.repo,
      artifact_id: Number(artifactId),
      pages_build_version: context.sha,
      oidc_token: idToken,
    }));
  } catch (error) {
    // The request error can contain the OIDC token in the request body.
    throw new Error(`Could not start GitHub Pages deployment (HTTP ${error.status ?? "unknown"}).`);
  }

  const deploymentId = deployment.id || deployment.status_url?.split("/").at(-1);
  if (!deploymentId || !deployment.page_url) {
    throw new Error("GitHub Pages did not return a deployment ID and site URL.");
  }
  core.info(`GitHub Pages deployment ${deploymentId} started for artifact ${artifactId}.`);

  for (let attempt = 0; attempt < 50; attempt++) {
    const { data } = await github.request("GET /repos/{owner}/{repo}/pages/deployments/{deploymentId}", {
      ...context.repo,
      deploymentId,
    });
    if (data.status === "succeed") {
      core.setOutput("page_url", deployment.page_url);
      return;
    }
    if (terminalFailures.has(data.status)) {
      throw new Error(`GitHub Pages deployment ${deploymentId} reported ${data.status}.`);
    }
    await delay(5000);
  }
  throw new Error(`GitHub Pages deployment ${deploymentId} did not complete within the polling window.`);
};
