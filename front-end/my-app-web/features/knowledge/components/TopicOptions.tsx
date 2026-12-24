import { TOPIC_GROUPS } from '../utils/topic-options';

/** The options of a topic `<select>`, grouped. */
export function TopicOptions() {
  return TOPIC_GROUPS.map((group) => (
    <optgroup key={group.label} label={group.label}>
      {group.topics.map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
    </optgroup>
  ));
}
