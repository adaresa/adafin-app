"""The walk's own logic: what it takes from Maestro's answers, and that its steps name real files."""

import json
from pathlib import Path
import re
import unittest

from walk import run

WALK = Path(__file__).resolve().parents[1]


class AnswerTests(unittest.TestCase):
    def test_a_flow_that_says_it_failed_has_failed(self):
        self.assertFalse(run.flow_passed(json.dumps({"success": False, "error": "Element not found"})))
        self.assertTrue(run.flow_passed(json.dumps({"success": True})))
        self.assertTrue(run.flow_passed("plain words"))

    def test_an_answer_says_what_failed_and_leaves_out_the_sign_in(self):
        said = {"success": False, "results": [{"success": False, "error": 'Assertion is false: "Watch" is visible'}], "env_vars": {"PASSWORD": "x"}}
        self.assertEqual(run.outcome(json.dumps(said)), 'Assertion is false: "Watch" is visible')
        self.assertEqual(run.outcome(json.dumps({"success": True, "results": [{"success": True}], "total_commands_executed": 4})), "4 steps done")
        self.assertEqual(run.outcome("Maestro gave no answer"), "Maestro gave no answer")

    def test_the_screen_lists_what_can_be_pressed_and_what_has_the_focus(self):
        tree = [{"b": "[0,0][9,9]", "c": [{"b": "[1,1][2,2]", "txt": "Play", "a11y": "Play", "rid": "play"},
                                          {"b": "[3,3][4,4]", "focused": True}, {"b": "[5,5][6,6]", "a11y": "Next", "enabled": False}]}]
        self.assertEqual(run.elements(tree), ['[1,1][2,2] "Play" #play', '[3,3][4,4] "" (focused)', '[5,5][6,6] "Next" (disabled)'])

    def test_a_tv_screen_says_where_the_focus_is(self):
        xml = '<hierarchy><node text="" content-desc="Play &amp; more" focused="true" bounds="[0,0][9,9]" /><node text="" focused="false" bounds="[1,1][2,2]" /></hierarchy>'
        self.assertEqual(run.android_elements(xml), ['[0,0][9,9] "Play & more" (focused)'])

    def test_a_list_of_steps_becomes_a_flow_and_a_flow_stays_as_it_is(self):
        self.assertEqual(run.flow('- tapOn: "Watch"'), 'appId: com.kvaus.adafin\n---\n- tapOn: "Watch"\n')
        whole = "appId: com.android.settings\n---\n- launchApp\n"
        self.assertEqual(run.flow(whole), whole)


class FileTests(unittest.TestCase):
    def test_every_step_a_walk_uses_is_there(self):
        for flow in [*WALK.glob("walks/*.yaml"), *WALK.glob("steps/*.yaml")]:
            for name in re.findall(r"(?:runFlow|file): *(\S+\.yaml)", flow.read_text()):
                with self.subTest(flow=flow.name, uses=name):
                    self.assertTrue((flow.parent / name).is_file())


if __name__ == "__main__":
    unittest.main()
