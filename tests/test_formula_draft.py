"""The optional provider only drafts expressions over the offered variables."""
import json
import unittest
from unittest.mock import Mock

from pipeline.world_workstation import ProviderError, draft


class FormulaDraftTests(unittest.TestCase):
    def setUp(self):
        self.client = Mock()
        self.body = {"question": "Estimate a lagged rate", "locale": "zh-CN",
                     "variables": [{"id": "birth_rate", "name": "出生率", "unit": "per 1,000"}]}

    def reply(self, expression, name="draft_indicator"):
        args = json.dumps({"expression": expression, "name": "Rate", "note": "definition"})
        self.client.reply.return_value = {"tool_calls": [{"function": {"name":name, "arguments":args}}]}

    def test_drafts_only_requested_bindings_and_carries_locale(self):
        self.reply("lag(birth_rate,1) * 2e-2")
        self.assertEqual(draft(self.client, self.body)["expression"], "lag(birth_rate,1) * 2e-2")
        call = self.client.reply.call_args
        sent = json.loads(call.args[0][1]["content"])
        self.assertEqual(sent["language"], "zh-CN")
        self.assertEqual(sent["inputs"], self.body["variables"])
        self.assertTrue(call.kwargs["require_tool"])
        self.reply("")
        self.assertEqual(draft(self.client, self.body)["expression"], "")

    def test_invalid_request_rejected_before_provider(self):
        for variables in ([], [{"id": None}], self.body["variables"] * 2):
            with self.subTest(variables=variables), self.assertRaises(ValueError):
                draft(self.client, {**self.body, "variables":variables})
        self.client.reply.assert_not_called()

    def test_distance_and_area_drafts_use_explicit_conversions(self):
        variables = [{"id": "rail", "unit": "miles"}, {"id": "area", "unit": "ft²"}]
        expression = "to_km(rail) / to_km2(area)"
        self.reply(expression)
        result = draft(self.client, {**self.body, "variables": variables})
        self.assertEqual(result["expression"], expression)
        instructions = self.client.reply.call_args.args[0][0]["content"]
        for name in ("to_km", "to_miles", "to_km2", "to_mi2"):
            self.assertIn(name + "(", instructions)

    def test_auto_tool_choice_gets_one_structured_retry(self):
        self.reply("birth_rate")
        self.client.reply.side_effect=[{"content":"I can draft that."},self.client.reply.return_value]
        self.assertEqual(draft(self.client,self.body)["expression"],"birth_rate")
        self.assertEqual(self.client.reply.call_count,2)

    def test_model_may_not_invent_variables_or_call_other_tools(self):
        for expr, name in [("deaths - births","draft_indicator"), ("birth_rate!", "draft_indicator"),
                           ("birth_rate","another_tool")]:
            self.reply(expr,name)
            with self.subTest(expression=expr,name=name), self.assertRaises(ProviderError):
                draft(self.client,self.body)
