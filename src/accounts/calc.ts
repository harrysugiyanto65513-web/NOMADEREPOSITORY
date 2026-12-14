// Semua Double VG = 0 : CV x jumlah server
// Ada Double VG yang ON : CV x (jumlah server x 2)
export function calcTotalBbc(servers: number, dbValues: number[], cv: number): number {
  const anyOn = dbValues.some((v) => v !== 0);
  return cv * (anyOn ? servers * 2 : servers);
}
