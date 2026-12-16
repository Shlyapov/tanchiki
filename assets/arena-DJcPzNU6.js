var e=`<map name="Арена" width="1200" height="1050" ground="#2f3430">
  <spawns>
    <spawn team="player" x="130" y="525"/>
    <spawn team="ally" x="160" y="340"/>
    <spawn team="ally" x="120" y="710"/>
    <spawn team="bot" x="1070" y="525"/>
    <spawn team="bot" x="1040" y="340"/>
    <spawn team="bot" x="1080" y="710"/>
  </spawns>
  <props>
    <!-- Центральный крест с укрытиями -->
    <prop type="wall" x="600" y="525" w="210" h="40"/>
    <prop type="wall" x="600" y="525" w="40" h="210"/>
    <prop type="barrel" x="470" y="525"/>
    <prop type="barrel" x="730" y="525"/>
    <prop type="crate" x="600" y="395"/>
    <prop type="crate" x="600" y="655"/>

    <!-- Боковые барьеры и руины -->
    <prop type="ruins" x="340" y="310" w="90" h="44"/>
    <prop type="ruins" x="860" y="310" w="90" h="44"/>
    <prop type="sandbags" x="340" y="740" w="90" h="32"/>
    <prop type="sandbags" x="860" y="740" w="90" h="32"/>

    <!-- Верх и низ арены -->
    <prop type="crate" x="600" y="190"/>
    <prop type="crate" x="600" y="860"/>
    <prop type="mud" x="450" y="210" w="110"/>
    <prop type="mud" x="750" y="840" w="110"/>

    <!-- Кусты и деревья -->
    <prop type="bush" x="310" y="525" w="76"/>
    <prop type="bush" x="890" y="525" w="76"/>
    <prop type="tree" x="460" y="840"/>
    <prop type="tree" x="740" y="210"/>
  </props>
</map>`;export{e as default};