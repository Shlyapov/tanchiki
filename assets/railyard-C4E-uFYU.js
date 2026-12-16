var e=`<map name="Депо" width="1400" height="900" ground="#302d29">
  <spawns>
    <spawn team="player" x="150" y="450"/>
    <spawn team="ally" x="150" y="220"/>
    <spawn team="ally" x="150" y="680"/>
    <spawn team="bot" x="1250" y="450"/>
    <spawn team="bot" x="1250" y="220"/>
    <spawn team="bot" x="1250" y="680"/>
  </spawns>
  <props>
    <!-- Железнодорожные пути -->
    <prop type="tracks" x="700" y="280" w="1400" h="64"/>
    <prop type="tracks" x="700" y="620" w="1400" h="64"/>

    <!-- Главные бетонные ДОТы -->
    <prop type="bunker" x="480" y="450" w="110" h="110"/>
    <prop type="bunker" x="920" y="450" w="110" h="110"/>

    <!-- Склады на флангах -->
    <prop type="building" x="700" y="120" w="220" h="110"/>
    <prop type="building" x="700" y="780" w="220" h="110"/>

    <!-- Баррикады из ящиков и мешков (разрушаемые проходы) -->
    <prop type="crate" x="700" y="395"/>
    <prop type="crate" x="700" y="450"/>
    <prop type="crate" x="700" y="505"/>
    <prop type="barrel" x="655" y="450"/>
    <prop type="barrel" x="745" y="450"/>

    <!-- Прикрытие на линиях -->
    <prop type="sandbags" x="340" y="210" w="34" h="80"/>
    <prop type="sandbags" x="1060" y="690" w="34" h="80"/>
    <prop type="ruins" x="430" y="710" w="95" h="45"/>
    <prop type="ruins" x="970" y="190" w="95" h="45"/>

    <!-- Воронки и грязь -->
    <prop type="mud" x="560" y="200" w="120"/>
    <prop type="mud" x="840" y="700" w="120"/>
  </props>
</map>`;export{e as default};