import copy
import json
import re
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from build_site import ASSETS, ROOT, build, check
from validate_tree import first_cousins, validate

class SiteTest(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((ROOT / 'family_tree.json').read_text(encoding='utf-8'))
        self.people = self.data['family']['people']

    def test_export(self):
        with tempfile.TemporaryDirectory() as name:
            path = Path(name)
            build(path)
            self.assertEqual(set(ASSETS), {item.name for item in path.iterdir()})
            (path / 'notes.txt').touch()
            self.assertRaises(ValueError, build, path)

    def test_sensitive_fields_fail_closed(self):
        for field in ('email','phone','notes','dob','address','public','health_condition'):
            data=copy.deepcopy(self.data)
            data['family']['people']['patrick'][field]='placeholder'
            self.assertRaises(ValueError, check, data)

    def test_profile_loader(self):
        with tempfile.TemporaryDirectory() as name:
            build(Path(name))
            for page in ('welcome.html','graph.html','index.html'):
                text=(Path(name)/page).read_text()
                self.assertIn('/api/relatives',text)
                self.assertNotIn('src="profiles.js"',text)
                self.assertNotIn('innerHTML', (ROOT/'profiles.js').read_text())
            self.assertIn('familyProfiles.display', (Path(name)/'graph.html').read_text())
        self.assertIn('profiles.js', (ROOT/'.github/workflows/publish-family.yml').read_text())

    def test_irish_family(self):
        page=(ROOT/'irish-family.html').read_text()
        for name in ('welcome','index','graph','cousins','irish-family'):
            html=(ROOT/(name+'.html')).read_text()
            self.assertIn('href="irish-family.html"',html.split('</nav>')[0])
        self.assertIn('mayo.svg',ASSETS)
        ET.parse(ROOT/'mayo.svg')
        for name in ('irish-family.html','mayo.svg'):
            self.assertIn(name,(ROOT/'.github/workflows/publish-family.yml').read_text())
            self.assertIn('/'+name+"'",(ROOT/'infra/publisher.yml').read_text())
        ids=re.findall(r'\bid="([^"]+)"',page)
        self.assertEqual(len(ids),len(set(ids)))
        for anchor in re.findall(r'href="#([^"]+)"',page):
            self.assertIn(anchor,ids)
        self.assertEqual(re.findall(r'href="index.html#([^"]+)" class="person"',page),
                         ['patrick','joe_sr','grandmother_ruff'])
        self.assertTrue({'martin_mclaughlin','winifred_mclaughlin'} <=
                        set(self.people['grandmother_ruff']['parentIds']))
        self.assertIn('/api/irish-family',page)
        self.assertNotIn('innerHTML',page)

    def test_mayo_visit(self):
        page=(ROOT/'irish-family.html').read_text()
        for target in ('visit', 'showroom', 'land-map', 'journey'):
            self.assertIn(f'href="#{target}"',page)
            self.assertIn(f'id="{target}"',page)
        for year in (1856, 1901, 1911, 1926):
            self.assertIn(f'aria-controls="land-{year}"',page)
            self.assertIn(f'id="land-{year}"',page)
        self.assertIn('www.openstreetmap.org/copyright',page)
        self.assertIn('opendata.cro.ie',page)
        self.assertNotIn('href="https://cortoonfurniture.ie',page)

    def test_links(self):
        self.assertFalse(validate(self.data))
        self.assertEqual(set(self.people['patrick']['parentIds']), {'joe_sr','debbie'})
        self.assertIn('jessica_ruff',self.people['patrick']['siblingIds'])
        self.assertIn('mary_maloney',self.people['grandfather_ruff']['additionalSpouseIds'])
        self.assertIn('annelis_wolter',self.people['rainer_gunther_wolter']['parentIds'])
        self.assertNotIn('rainer_richard_wolter',self.people['annelis_wolter']['childrenIds'])
        cousins=set(first_cousins(self.people))
        self.assertTrue({'michael_fischer','andrea_fischer','dennis_ruff','barry_ruff','kristina_wolter'} <= cousins)
        self.assertFalse({'patrick','jessica_ruff','joseph_michael_pichler_fischer','joe_sr'} & cousins)

    def test_confirmed_branches(self):
        cousins=set(first_cousins(self.people))
        self.assertTrue({'theresa_thompson','roy_david_thompson','joseph_thompson'} <= cousins)
        for child in ('brandy_ruff','hunter_ruff'):
            self.assertEqual(set(self.people[child]['parentIds']),{'tom_ruff','colleen_walker'})
            self.assertNotIn(child,cousins)
        self.assertIn('rainer_gunther_wolter', self.people['kristina_wolter']['parentIds'])
        self.assertEqual(set(self.people['marie_becker']['grandchildIds']),{'karen_ruff','ron_ruff'})
        self.assertIn('marie_becker',self.people['grandfather_ruff']['parentIds'])
        self.assertIn('grandfather_ruff', self.people['marie_becker']['childrenIds'])
        self.people['ron_ruff']['grandparentIds']=[]
        self.assertTrue(any('marie_becker' in e for e in validate(self.data)))

    def test_reject_cycles(self):
        self.people['joe_sr']['parentIds'].append('patrick')
        self.people['patrick']['childrenIds'].append('joe_sr')
        self.assertTrue(any('cycle' in s for s in validate(self.data)))

    def test_missing_inverse(self):
        self.people['grandfather_ruff']['additionalSpouseIds']=[]
        self.assertTrue(any('mary_maloney' in s for s in validate(self.data)))
