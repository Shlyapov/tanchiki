var e=`<map name="Лабиринт" width="1250" height="1050" ground="#282b2c">
  <spawns>
    <spawn team="player" x="130" y="525"/>
    <spawn team="ally" x="130" y="290"/>
    <spawn team="ally" x="130" y="760"/>
    <spawn team="bot" x="1120" y="525"/>
    <spawn team="bot" x="1120" y="290"/>
    <spawn team="bot" x="1120" y="760"/>
  </spawns>
  <props>
    <!-- Внешние и внутренние стены коридоров -->
    <prop type="wall" x="380" y="330" w="36" h="260"/>
    <prop type="wall" x="380" y="720" w="36" h="260"/>
    <prop type="wall" x="870" y="330" w="36" h="260"/>
    <prop type="wall" x="870" y="720" w="36" h="260"/>

    <prop type="wall" x="625" y="250" w="260" h="36"/>
    <prop type="wall" x="625" y="800" w="260" h="36"/>

    <!-- Центральный укрепрайон -->
    <prop type="bunker" x="625" y="525" w="100" h="100"/>
    <prop type="sandbags" x="515" y="455" w="70" h="30"/>
    <prop type="sandbags" x="735" y="595" w="70" h="30"/>
    <prop type="ruins" x="515" y="595" w="75" h="42"/>
    <prop type="ruins" x="735" y="455" w="75" h="42"/>

    <!-- Ящики и бочки в проходах -->
    <prop type="crate" x="260" y="525"/>
    <prop type="crate" x="990" y="525"/>
    <prop type="crate" x="625" y="130"/>
    <prop type="crate" x="625" y="920"/>
    <prop type="barrel" x="445" y="200"/>
    <prop type="barrel" x="805" y="850"/>

    <!-- Укрытия у флангов -->
    <prop type="bush" x="250" y="180" w="70"/>
    <prop type="bush" x="1000" y="870" w="70"/>
    <prop type="tree" x="250" y="870"/>
    <prop type="tree" x="1000" y="180"/>
  </props>
</map>`;export{e as default};