var e=`<map name="Лабиринт" width="2500" height="1950" ground="#2c352b" borderProp="wall" borderSpacing="120"
     boundary="460,140 2040,140 2360,520 2360,1430 2040,1810 460,1810 140,1430 140,520">
  <!-- Левый фланг: игрок + 2 союзника -->
  <spawn team="player" x="300" y="975" />
  <spawn team="ally" x="340" y="420" />
  <spawn team="ally" x="340" y="1530" />

  <!-- Правый фланг: 3 врага -->
  <spawn team="bot" x="2200" y="975" />
  <spawn team="bot" x="2160" y="420" />
  <spawn team="bot" x="2160" y="1530" />

  <!-- Верхний коридор: сплошная стена с проёмом только в центре -->
  <prop type="building" x="640" y="430" w="240" h="120" />
  <prop type="building" x="880" y="430" w="240" h="120" />
  <prop type="building" x="1620" y="430" w="240" h="120" />
  <prop type="building" x="1860" y="430" w="240" h="120" />

  <!-- Нижний коридор: сплошная стена с проёмом только в центре -->
  <prop type="building" x="640" y="1520" w="240" h="120" />
  <prop type="building" x="880" y="1520" w="240" h="120" />
  <prop type="building" x="1620" y="1520" w="240" h="120" />
  <prop type="building" x="1860" y="1520" w="240" h="120" />

  <!-- Вертикальная стена №1 (X=640): проход только вверху (y < 640) -->
  <prop type="building" x="640" y="760" w="120" h="240" />
  <prop type="bunker" x="640" y="1000" w="120" h="240" />
  <prop type="building" x="640" y="1240" w="120" h="240" />

  <!-- Вертикальная стена №2 (X=960): проход только внизу (y > 1300) -->
  <prop type="building" x="960" y="610" w="120" h="240" />
  <prop type="bunker" x="960" y="850" w="120" h="240" />
  <prop type="building" x="960" y="1090" w="120" h="240" />

  <!-- Центральный узел (свободный проезд через верхний коридор вправо) -->
  <prop type="building" x="1260" y="1030" w="180" h="140" />
  <prop type="bunker" x="1260" y="1290" w="180" h="120" />

  <!-- Вертикальная стена №3 (X=1540): проход только вверху (y < 640) -->
  <prop type="building" x="1540" y="880" w="120" h="240" />
  <prop type="bunker" x="1540" y="1120" w="120" h="240" />
  <prop type="building" x="1540" y="1360" w="120" h="240" />

  <!-- Вертикальная стена №4 (X=1860): проход только внизу (y > 1300) -->
  <prop type="building" x="1860" y="610" w="120" h="240" />
  <prop type="bunker" x="1860" y="850" w="120" h="240" />
  <prop type="building" x="1860" y="1090" w="120" h="240" />

  <!-- Чистые тактические укрытия строго по центру широких проходов -->
  <prop type="sandbags" x="800" y="1380" w="96" h="34" />
  <prop type="sandbags" x="1700" y="570" w="96" h="34" />
  <prop type="barricade" x="1260" y="570" w="96" h="28" />
  <prop type="barricade" x="1260" y="1420" w="96" h="28" />
  <prop type="crate" x="460" y="975" />
  <prop type="crate" x="2040" y="975" />
  <prop type="barrel" x="800" y="760" />
  <prop type="barrel" x="1700" y="1190" />
</map>`;export{e as default};