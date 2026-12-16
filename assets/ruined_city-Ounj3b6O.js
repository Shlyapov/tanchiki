var e=`<map name="Разрушенный город" width="1600" height="1300" ground="#3a352e"
     borderProp="low_wall" borderSpacing="110"
     boundary="80,180 180,80 1420,80 1520,180 1520,1120 1420,1220 180,1220 80,1120">
  <!-- ===== STREETS ===== -->
  <prop type="road" x="800" y="650" w="1600" h="150" />
  <prop type="road" x="800" y="650" w="150" h="1300" />
  <prop type="road" x="800" y="350" w="1200" h="100" />
  <prop type="road" x="800" y="950" w="1200" h="100" />

  <!-- ===== NW QUADRANT ===== -->
  <prop type="building" x="250" y="200" w="180" h="160" />
  <prop type="building" x="500" y="200" w="150" h="160" />
  <prop type="building" x="250" y="480" w="180" h="140" />
  <prop type="building" x="500" y="480" w="150" h="140" />
  <prop type="rubble" x="650" y="500" w="80" />
  <prop type="generator" x="150" y="500" w="60" h="40" />
  <prop type="fence" x="200" y="500" w="150" h="12" />
  <prop type="crater" x="600" y="350" w="80" />
  <prop type="bush" x="650" y="150" />

  <!-- ===== NE QUADRANT ===== -->
  <prop type="building" x="1100" y="200" w="180" h="160" />
  <prop type="building" x="1350" y="200" w="150" h="160" />
  <prop type="building" x="1100" y="480" w="180" h="140" />
  <prop type="building" x="1350" y="480" w="150" h="140" />
  <prop type="rubble" x="950" y="500" w="80" />
  <prop type="generator" x="1450" y="500" w="60" h="40" />
  <prop type="fence" x="1400" y="500" w="150" h="12" />
  <prop type="crater" x="1000" y="350" w="80" />
  <prop type="bush" x="950" y="150" />

  <!-- ===== SW QUADRANT ===== -->
  <prop type="building" x="250" y="810" w="180" h="150" />
  <prop type="building" x="500" y="810" w="150" h="150" />
  <prop type="building" x="250" y="1100" w="180" h="150" />
  <prop type="building" x="500" y="1100" w="150" h="150" />
  <prop type="rubble" x="650" y="900" w="80" />
  <prop type="cable_drum" x="150" y="800" />
  <prop type="crater" x="600" y="950" w="80" />
  <prop type="bush" x="650" y="1150" />

  <!-- ===== SE QUADRANT ===== -->
  <prop type="building" x="1100" y="810" w="180" h="150" />
  <prop type="building" x="1350" y="810" w="150" h="150" />
  <prop type="building" x="1100" y="1100" w="180" h="150" />
  <prop type="building" x="1350" y="1100" w="150" h="150" />
  <!--<prop type="rubble" x="950" y="900" w="80" />-->
  <!--<prop type="cable_drum" x="1450" y="800" />-->
  <!--<prop type="crater" x="1000" y="950" w="80" />-->
  <!--<prop type="bush" x="950" y="1150" />-->

  <!-- ===== STREET COVER ===== -->
  <!-- Truck wrecks: destructible roadblocks on the main lanes -->
  <prop type="truck_wreck" x="600" y="650" angle="0" />
  <prop type="truck_wreck" x="1000" y="650" angle="0" />
  <prop type="truck_wreck" x="800" y="500" angle="90" />
  <prop type="truck_wreck" x="800" y="800" angle="90" />

  <!-- Craters in the streets: pure decals -->
  <prop type="crater" x="400" y="650" w="110" />
  <prop type="crater" x="1200" y="650" w="110" />
  <prop type="crater" x="800" y="250" w="100" />
  <prop type="crater" x="800" y="1100" w="100" />

  <!-- Hedges lining the main street (soft cover) -->
  <prop type="hedge" x="400" y="560" w="24" h="120" />
  <prop type="hedge" x="400" y="740" w="120" h="24" />
  <prop type="hedge" x="1200" y="560" w="120" h="24" />
  <prop type="hedge" x="1200" y="740" w="120" h="24" />

  <!-- Jersey barriers in the street (destructible, solid) -->
  <prop type="jersey_barrier" x="300" y="650" w="120" h="28" />
  <prop type="jersey_barrier" x="1300" y="650" w="28" h="120" />

  <!-- ===== CORNER TREES (moved inward to fit the chamfer) ===== -->
  <prop type="tree" x="130" y="230" />
  <prop type="tree" x="1470" y="230" />
  <prop type="tree" x="130" y="1070" />
  <prop type="tree" x="1470" y="1070" />

  <!-- ===== SPAWNS ===== -->
  <spawn team="player" x="200" y="650" />
  <spawn team="ally" x="200" y="350" />
  <spawn team="ally" x="200" y="950" />
  <spawn team="ally" x="375" y="350" />
  <spawn team="ally" x="375" y="950" />
  <spawn team="bot" x="1400" y="650" />
  <spawn team="bot" x="1400" y="350" />
  <spawn team="bot" x="1400" y="950" />
  <spawn team="bot" x="1225" y="350" />
  <spawn team="bot" x="1225" y="950" />
</map>`;export{e as default};