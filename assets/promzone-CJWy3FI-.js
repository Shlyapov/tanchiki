var e=`<map name="Промзона" width="1300" height="1050" ground="#2c2e2b">
  <spawns>
    <spawn team="player" x="140" y="525"/>
    <spawn team="ally" x="140" y="300"/>
    <spawn team="ally" x="140" y="750"/>
    <spawn team="bot" x="1160" y="525"/>
    <spawn team="bot" x="1160" y="300"/>
    <spawn team="bot" x="1160" y="750"/>
  </spawns>
  <props>
    <!-- Дорожная сеть -->
    <prop type="road" x="650" y="525" w="1300" h="170"/>
    <prop type="road" x="650" y="525" w="170" h="1050"/>

    <!-- Кварталы (здания) -->
    <prop type="building" x="390" y="290" w="180" h="150"/>
    <prop type="building" x="910" y="290" w="180" h="150"/>
    <prop type="building" x="390" y="760" w="180" h="150"/>
    <prop type="building" x="910" y="760" w="180" h="150"/>

    <!-- Центральные руины (можно перестреливаться поверх них) -->
    <prop type="ruins" x="530" y="420" w="85" h="45"/>
    <prop type="ruins" x="770" y="630" w="85" h="45"/>
    <prop type="sandbags" x="770" y="420" w="80" h="32"/>
    <prop type="sandbags" x="530" y="630" w="80" h="32"/>

    <!-- Фланговые укрытия и разрушаемые баррикады -->
    <prop type="wall" x="650" y="140" w="45" h="120"/>
    <prop type="wall" x="650" y="910" w="45" h="120"/>
    <prop type="crate" x="490" y="140"/>
    <prop type="crate" x="810" y="910"/>
    <prop type="barrel" x="535" y="290"/>
    <prop type="barrel" x="765" y="760"/>

    <!-- Зелень у спавнов -->
    <prop type="tree" x="260" y="140"/>
    <prop type="tree" x="1040" y="910"/>
    <prop type="bush" x="290" y="880"/>
    <prop type="bush" x="1010" y="170"/>
  </props>
</map>`;export{e as default};