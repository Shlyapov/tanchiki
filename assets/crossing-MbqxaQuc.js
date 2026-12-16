var e=`<map name="Переправа" width="1450" height="950" ground="#2f3428">
  <spawns>
    <spawn team="player" x="150" y="475"/>
    <spawn team="ally" x="150" y="230"/>
    <spawn team="ally" x="150" y="720"/>
    <spawn team="bot" x="1300" y="475"/>
    <spawn team="bot" x="1300" y="230"/>
    <spawn team="bot" x="1300" y="720"/>
  </spawns>
  <props>
    <!-- Река по центру, но оставляет проходы сверху и снизу -->
    <prop type="water" x="725" y="475" w="220" h="520"/>

    <!-- Верхний и нижний маршруты -->
    <prop type="road" x="725" y="140" w="1450" h="130"/>
    <prop type="wall" x="725" y="65" w="650" h="30"/>
    <prop type="wall" x="725" y="215" w="650" h="30"/>

    <prop type="road" x="725" y="810" w="1450" h="130"/>
    <prop type="wall" x="725" y="735" w="650" h="30"/>
    <prop type="wall" x="725" y="885" w="650" h="30"/>

    <!-- Центральный остров / коса между водой и дорогами -->
    <prop type="bunker" x="725" y="475" w="95" h="95"/>
    <prop type="sandbags" x="560" y="340" w="75" h="30"/>
    <prop type="sandbags" x="890" y="610" w="75" h="30"/>

    <!-- Укрытия на левом и правом берегах -->
    <prop type="crate" x="430" y="475"/>
    <prop type="crate" x="1020" y="475"/>
    <prop type="barrel" x="475" y="475"/>
    <prop type="barrel" x="975" y="475"/>
    <prop type="ruins" x="430" y="140" w="85" h="40"/>
    <prop type="ruins" x="1020" y="810" w="85" h="40"/>

    <!-- Зелень и грязь -->
    <prop type="bush" x="310" y="340" w="72"/>
    <prop type="bush" x="1140" y="610" w="72"/>
    <prop type="mud" x="340" y="620" w="110"/>
    <prop type="mud" x="1110" y="330" w="110"/>
  </props>
</map>`;export{e as default};