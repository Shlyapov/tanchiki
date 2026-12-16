var e=`<map name="Секционный комплекс" ground="#7b7544">
  <!-- Асимметричный ступенчатый контур из 4 секций -->
  <sections>
    <section x="0" y="320" w="680" h="980" />
    <section x="680" y="80" w="1120" h="1220" />
    <section x="1800" y="220" w="460" h="740" />
    <section x="1160" y="1300" w="640" h="420" />
  </sections>
  <props>
  <!-- 1. СТЫКУЮЩАЯСЯ ДОРОЖНАЯ СЕТЬ -->
    <prop type="road" x="260" y="860" w="520" h="150" angle="0" />
    <prop type="road" x="760" y="860" w="520" h="150" angle="0" />
    <prop type="road" x="1260" y="860" w="520" h="150" angle="0" />
    <prop type="road" x="1890" y="860" w="780" h="150" angle="0" />

    <prop type="road" x="1180" y="570" w="150" h="620" angle="0" />
    <prop type="road" x="1385" y="260" w="560" h="140" angle="0" />

    <prop type="road" x="1480" y="1220" w="150" h="720" angle="0" />

    <!-- 2. БЕТОННЫЕ ПЛОЩАДКИ И ДВОРЫ -->
    <prop type="concrete_pad" x="210" y="860" w="220" h="220" />
    <prop type="concrete_pad" x="1180" y="860" w="240" h="240" />
    <prop type="concrete_pad" x="1480" y="860" w="240" h="240" />
    <prop type="concrete_pad" x="480" y="545" w="320" h="230" />
    <prop type="concrete_pad" x="1570" y="560" w="320" h="230" />
    <prop type="concrete_pad" x="2020" y="560" w="260" h="280" />

    <!-- 3. БОЛЬШИЕ И ДЛИННЫЕ ЗДАНИЯ (вне дорог) -->
    <!-- Длинный ангар / корпус вдоль верхней части левого сектора -->
    <prop type="building" x="460" y="380" w="340" h="115" />

    <!-- Большой Г-образный производственный комплекс слева-вверху -->
    <prop type="compound" x="480" y="545" w="280" h="200" angle="0">
      <part shape="rect" x="-55" y="0" w="170" h="190" angle="0" color="#4a4f57" />
      <part shape="rect" x="65" y="35" w="110" h="120" angle="0" color="#43474e" />
    </prop>

    <!-- Длинный нижний корпус вдоль южного края западного сектора -->
    <prop type="building" x="430" y="1225" w="360" h="110" />

    <!-- Большой Г-образный гарнизонный блок ниже главной дороги -->
    <prop type="compound" x="620" y="1095" w="270" h="185" angle="0">
      <part shape="rect" x="40" y="0" w="190" h="180" angle="0" color="#4a4f57" />
      <part shape="rect" x="-80" y="-30" w="100" h="120" angle="0" color="#43474e" />
    </prop>

    <!-- Крупное здание у верхне-центрального узла -->
    <prop type="building" x="890" y="570" w="215" h="180" />

    <!-- Длинный северный корпус выше верхнего проезда -->
    <prop type="building" x="950" y="145" w="320" h="110" />

    <!-- Большой Г-образный складской комплекс справа-вверху -->
    <prop type="compound" x="1570" y="560" w="280" h="200" angle="0">
      <part shape="rect" x="-55" y="0" w="170" h="190" angle="0" color="#4a4f57" />
      <part shape="rect" x="65" y="-35" w="110" h="120" angle="0" color="#43474e" />
    </prop>

    <!-- Крупные строения в восточном и южном секторах -->
    <prop type="bunker" x="1560" y="165" w="125" h="125" />
    <prop type="building" x="2040" y="430" w="200" h="170" />
    <prop type="container" x="2060" y="655" w="150" h="66" angle="90" />
    <prop type="container" x="1975" y="655" w="150" h="66" angle="90" />

    <prop type="bunker" x="1310" y="1555" w="125" h="125" />
    <prop type="building" x="1660" y="1535" w="200" h="165" />

    <!-- 4. БАРЬЕРЫ, УКРЫТИЯ И ДЕКОР -->
    <prop type="container" x="145" y="545" w="140" h="66" angle="0" />
    <prop type="low_wall" x="145" y="625" w="140" h="32" angle="0" />
    <prop type="low_wall" x="345" y="730" w="135" h="32" angle="0" />
    <prop type="sandbags" x="350" y="990" w="100" h="34" angle="0" />

    <prop type="low_wall" x="1030" y="720" w="125" h="32" angle="90" />
    <prop type="sandbags" x="1030" y="1000" w="100" h="34" angle="0" />
    <prop type="low_wall" x="1310" y="460" w="125" h="32" angle="90" />
    <prop type="barricade" x="1640" y="720" w="105" h="28" angle="0" />
    <prop type="sandbags" x="1340" y="1010" w="100" h="34" angle="0" />

    <!-- Грузы у зданий и контейнеров -->
    <prop type="crate" x="1010" y="505" w="44" h="44" />
    <prop type="crate" x="1010" y="553" w="44" h="44" />
    <prop type="crate" x="1010" y="601" w="44" h="44" />
    <prop type="barrel" x="1055" y="505" w="32" h="32" />
    <prop type="barrel" x="1055" y="545" w="32" h="32" />

    <prop type="crate" x="1915" y="625" w="44" h="44" />
    <prop type="crate" x="1915" y="673" w="44" h="44" />
    <prop type="barrel" x="1915" y="720" w="32" h="32" />

    <!-- Растительность по краям карты -->
    <prop type="tree" x="130" y="410" w="64" />
    <prop type="bush" x="220" y="410" w="84" />
    <prop type="tree" x="140" y="1210" w="64" />
    <prop type="bush" x="235" y="1215" w="84" />
    <prop type="tree" x="740" y="155" w="62" />
    <prop type="bush" x="1730" y="1165" w="84" />
    <prop type="tree" x="1220" y="1410" w="64" />
    <prop type="bush" x="1860" y="1140" w="82" />
  </props>
  <!-- 5. ТОЧКИ СПАВНА -->
  <spawns>
    <spawn team="player" x="160" y="860" />
    <spawn team="ally" x="160" y="700" />
    <spawn team="ally" x="180" y="1040" />
    <spawn team="ally" x="480" y="720" />
    <spawn team="ally" x="480" y="980" />
    <spawn team="ally" x="760" y="960" />
    <spawn team="ally" x="1180" y="740" />

    <spawn team="bot" x="1385" y="260" />
    <spawn team="bot" x="1040" y="260" />
    <spawn team="bot" x="1890" y="740" />
    <spawn team="bot" x="2150" y="860" />
    <spawn team="bot" x="1890" y="1020" />
    <spawn team="bot" x="1480" y="1360" />
    <spawn team="bot" x="1660" y="1320" />
  </spawns>
</map>`;export{e as default};