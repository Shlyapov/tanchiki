var e=`<map name="Граница" width="2000" height="1000" ground="#3a3c35">
  <!-- ===== ROADS ===== -->
  <prop type="road" x="425" y="500" w="850" h="140" />
  <prop type="road" x="1575" y="500" w="850" h="140" />
  <prop type="road" x="1000" y="250" w="900" h="160" />
  <prop type="road" x="1000" y="850" w="900" h="160" />
  <prop type="road" x="550" y="500" w="140" h="1000" />
  <prop type="road" x="1450" y="500" w="140" h="1000" />

  <!-- ===== CENTRAL DIVIDER ===== -->
  <prop type="wall" x="1000" y="85" w="60" h="170" />
  <prop type="wall" x="1000" y="365" w="60" h="70" />
  <prop type="building" x="1000" y="550" w="120" h="300" />
  <prop type="wall" x="1000" y="735" w="60" h="70" />
  <prop type="wall" x="1000" y="965" w="60" h="70" />

  <!-- ===== CHECKPOINT COMPLEX ===== -->
  <prop type="concrete_pad" x="1000" y="550" w="320" h="380" />
  <prop type="parking" x="870" y="550" w="120" h="200" />
  <prop type="parking" x="1130" y="550" w="120" h="200" />
  <prop type="container" x="900" y="550" w="130" h="64" angle="90" />
  <prop type="container" x="1100" y="550" w="130" h="64" angle="90" />
  <prop type="watchtower" x="850" y="420" />
  <prop type="watchtower" x="1150" y="420" />
  <prop type="watchtower" x="850" y="680" />
  <prop type="watchtower" x="1150" y="680" />

  <!-- ===== GATES (destructible choke points) ===== -->
  <prop type="gate" x="1000" y="250" w="180" h="100" />
  <prop type="gate" x="1000" y="850" w="180" h="100" />

  <!-- ===== WEST (PLAYER) SIDE ===== -->
  <prop type="building" x="300" y="200" w="200" h="160" />
  <prop type="building" x="300" y="800" w="220" h="140" />
  <prop type="building" x="450" y="150" w="120" h="100" />
  <prop type="building" x="450" y="850" w="120" h="100" />
  <prop type="parking" x="300" y="350" w="200" h="100" />
  <prop type="container" x="150" y="650" w="130" h="64" angle="90" />
  <prop type="jersey_barrier" x="200" y="410" w="120" h="28" />
  <prop type="jersey_barrier" x="400" y="410" w="120" h="28" />
  <prop type="jersey_barrier" x="200" y="590" w="120" h="28" />
  <prop type="jersey_barrier" x="400" y="590" w="120" h="28" />
  <prop type="truck_wreck" x="600" y="700" angle="0" />
  <prop type="billboard" x="400" y="400" w="100" h="16" />
  <prop type="fence" x="200" y="50" w="150" h="12" />
  <prop type="crater" x="300" y="600" w="100" />
  <prop type="crater" x="200" y="300" w="80" />
  <prop type="tree" x="100" y="100" />
  <prop type="tree" x="100" y="900" />
  <prop type="bush" x="500" y="100" />
  <prop type="bush" x="500" y="900" />

  <!-- ===== EAST (BOT) SIDE ===== -->
  <prop type="building" x="1700" y="200" w="200" h="160" />
  <prop type="building" x="1700" y="800" w="220" h="140" />
  <prop type="building" x="1550" y="150" w="120" h="100" />
  <prop type="building" x="1550" y="850" w="120" h="100" />
  <prop type="parking" x="1700" y="350" w="200" h="100" />
  <prop type="container" x="1850" y="650" w="130" h="64" angle="90" />
  <prop type="jersey_barrier" x="1800" y="410" w="120" h="28" />
  <prop type="jersey_barrier" x="1600" y="410" w="120" h="28" />
  <prop type="jersey_barrier" x="1800" y="590" w="120" h="28" />
  <prop type="jersey_barrier" x="1600" y="590" w="120" h="28" />
  <prop type="truck_wreck" x="1400" y="700" angle="0" />
  <prop type="billboard" x="1600" y="400" w="100" h="16" />
  <prop type="fence" x="1650" y="50" w="150" h="12" />
  <prop type="crater" x="1700" y="600" w="100" />
  <prop type="crater" x="1800" y="300" w="80" />
  <prop type="tree" x="1900" y="100" />
  <prop type="tree" x="1900" y="900" />
  <prop type="bush" x="1500" y="100" />
  <prop type="bush" x="1500" y="900" />

  <!-- ===== SPAWNS ===== -->
  <spawn team="player" x="150" y="300" />
  <spawn team="ally" x="150" y="760" />
  <spawn team="ally" x="250" y="500" />
  <spawn team="ally" x="350" y="250" />
  <spawn team="ally" x="350" y="700" />
  <spawn team="bot" x="1850" y="300" />
  <spawn team="bot" x="1850" y="760" />
  <spawn team="bot" x="1750" y="500" />
  <spawn team="bot" x="1650" y="320" />
  <spawn team="bot" x="1650" y="700" />
</map>`;export{e as default};