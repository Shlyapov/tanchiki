var e=`<map name="Остров и Брод" width="1150" height="1150" ground="#283024">
  <spawns>
    <spawn team="player" x="160" y="180"/>
    <spawn team="ally" x="320" y="140"/>
    <spawn team="ally" x="140" y="340"/>
    <spawn team="bot" x="990" y="970"/>
    <spawn team="bot" x="830" y="1010"/>
    <spawn team="bot" x="1010" y="810"/>
  </spawns>
  <props>
    <!-- Водные преграды (оставляют центральный остров и фланги) -->
    <prop type="water" x="390" y="760" w="240" h="240"/>
    <prop type="water" x="760" y="390" w="240" h="240"/>

    <!-- Центральный укрепрайон -->
    <prop type="bunker" x="575" y="575" w="110" h="110"/>
    <prop type="sandbags" x="460" y="510" w="75" h="32"/>
    <prop type="sandbags" x="690" y="640" w="75" h="32"/>

    <!-- Лесные и болотные фланги -->
    <prop type="mud" x="890" y="210" w="140"/>
    <prop type="mud" x="260" y="940" w="140"/>
    <prop type="ruins" x="780" y="180" w="90" h="48"/>
    <prop type="ruins" x="370" y="970" w="90" h="48"/>

    <!-- Кусты для засад и деревья -->
    <prop type="bush" x="575" y="260" w="85"/>
    <prop type="bush" x="575" y="890" w="85"/>
    <prop type="tree" x="450" y="230"/>
    <prop type="tree" x="700" y="920"/>
    <prop type="tree" x="210" y="560"/>
    <prop type="tree" x="940" y="590"/>

    <!-- Ящики на центре -->
    <prop type="crate" x="515" y="635"/>
    <prop type="crate" x="635" y="515"/>
  </props>
</map>`;export{e as default};