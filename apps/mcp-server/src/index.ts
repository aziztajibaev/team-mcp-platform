const useStdio = process.argv.includes("--stdio");

async function main(): Promise<void> {
  if (useStdio) {
    const { startStdioMcpServer } = await import("./stdio.js");
    await startStdioMcpServer();
  } else {
    const { startHttpMcpServer } = await import("./http.js");
    startHttpMcpServer();
  }
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
