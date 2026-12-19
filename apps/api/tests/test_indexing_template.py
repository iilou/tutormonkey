from pathlib import Path

import yaml

TEMPLATE = Path(__file__).resolve().parents[3] / "infra" / "indexing" / "template.yaml"


class CloudFormationLoader(yaml.SafeLoader):
    pass


def keep_tag(loader, tag_suffix, node):
    if isinstance(node, yaml.ScalarNode):
        return {tag_suffix: loader.construct_scalar(node)}
    if isinstance(node, yaml.SequenceNode):
        return {tag_suffix: loader.construct_sequence(node)}
    return {tag_suffix: loader.construct_mapping(node)}


CloudFormationLoader.add_multi_constructor("!", keep_tag)


def load_template() -> dict:
    return yaml.load(TEMPLATE.read_text(encoding="utf-8"), Loader=CloudFormationLoader)


def test_index_function_may_change_message_visibility():
    index_function = load_template()["Resources"]["IndexFunction"]["Properties"]

    policies = index_function.get("Policies", [])

    poller_queues = [policy["SQSPollerPolicy"]["QueueName"] for policy in policies if "SQSPollerPolicy" in policy]
    assert poller_queues == [{"GetAtt": "IndexQueue.QueueName"}]
