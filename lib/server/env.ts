export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Environment variable ${name} belum diisi. Tambahkan di Vercel > Settings > Environment Variables, lalu redeploy.`);
  return value;
}
