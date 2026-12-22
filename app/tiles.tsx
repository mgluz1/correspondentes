// Símbolo da GoiásFomento em vetor, traçado a partir de public/goias.png, nas cores da marca.
// A ordem é a da montagem: da base para o alto. É decorativo: o nome do órgão já está no logo do cabeçalho.
const tiles = [
  ["#c78a3e", "M34.5 114Q52.6 128.6 70 144Q49.1 164.1 29 185Q14.2 168.9 1 151.5Q15.5 130.8 34.5 114Z"],
  ["#c78a3e", "M91.5 68Q116.2 78.7 139 93Q108.8 112.4 81 135Q62.2 120.6 44 105.5Q65.3 83.6 91.5 68Z"],
  ["#003e52", "M50 48Q66.2 55.3 82 63.5Q58 80.7 36.5 101Q23.1 91.8 11 81Q28.9 62.6 50 48Z"],
  ["#c78a3e", "M150.5 35Q176.6 45.3 200 61Q174.8 73.1 150 86Q125.7 73.1 101 61Q124.4 45.3 150.5 35Z"],
  ["#003e52", "M102 15Q122.7 20.6 142 30Q117 43.1 92.5 57Q75.3 50.2 59 41.5Q78.7 25.3 102 15Z"],
  ["#808285", "M63.5 1Q78.6 5.6 93 12Q72.5 25.9 51 38Q38.1 34.1 27 26.5Q43.5 11.3 63.5 1Z"],
] as const;

export function Tiles() {
  return (
    <svg className="tiles" viewBox="0 0 202 187" aria-hidden="true" focusable="false">
      {tiles.map(([fill, d], i) => (
        <path key={d} fill={fill} d={d} style={{ animationDelay: `${120 + i * 60}ms` }} />
      ))}
    </svg>
  );
}
