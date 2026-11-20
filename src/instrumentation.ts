/* Runs once when the Next.js server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { recoverJobs } = await import('./server/pipeline/jobs');
  await recoverJobs().catch(() => console.error('Could not recover interrupted jobs.'));
}
