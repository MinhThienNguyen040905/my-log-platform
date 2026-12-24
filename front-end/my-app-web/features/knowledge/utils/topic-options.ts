/** Topic codes an admin can write for; codes and names follow knowledge-content/ (tp-v1, extra). */
export const TOPIC_GROUPS: { label: string; topics: [code: string, name: string][] }[] = [
  {
    label: 'Chủ đề chung',
    topics: [
      ['SELF_CARE', 'Tự chăm sóc'],
      ['SLEEP', 'Giấc ngủ'],
      ['WORK', 'Công việc'],
      ['HEALTH', 'Sức khỏe'],
      ['RELATIONSHIPS', 'Các mối quan hệ'],
      ['OTHER', 'Khác'],
    ],
  },
  {
    label: 'Kiểu suy nghĩ',
    topics: [
      ['TP_ALL_OR_NOTHING', 'Nghĩ kiểu "tất cả hoặc không có gì"'],
      ['TP_AVOIDANCE', 'Né tránh'],
      ['TP_CATASTROPHIZING', 'Đoán trước điều tệ nhất'],
      ['TP_DISCOUNTING_POSITIVE', 'Gạt bỏ điều tốt'],
      ['TP_EMOTIONAL_REASONING', 'Lấy cảm xúc làm bằng chứng'],
      ['TP_HARSH_SELF_CRITICISM', 'Giọng nói bên trong khắt khe'],
      ['TP_MIND_READING', 'Đoán ý người khác'],
      ['TP_NEGLECTED_REST', 'Ít dành thời gian nghỉ'],
      ['TP_OVERGENERALIZATION', 'Vơ đũa cả nắm'],
      ['TP_PEOPLE_PLEASING', 'Khó từ chối, đặt người khác lên trước'],
      ['TP_PERFECTIONISM', 'Cầu toàn'],
      ['TP_PERSONALIZATION', 'Nhận hết lỗi về mình'],
      ['TP_PROCRASTINATION_GUILT', 'Trì hoãn rồi tự trách'],
      ['TP_RUMINATION', 'Nghĩ đi nghĩ lại chuyện đã qua'],
      ['TP_SELF_LABELING', 'Dán nhãn bản thân'],
      ['TP_SHOULD_STATEMENTS', 'Áp lực "phải"'],
      ['TP_SOCIAL_WITHDRAWAL', 'Thu mình'],
      ['TP_SUSTAINED_OVERLOAD', 'Quá tải kéo dài'],
      ['TP_WORRY_LOOP', 'Lo lắng vòng tròn về tương lai'],
    ],
  },
  {
    label: 'Hành trình',
    topics: [
      ['JR_FADED_POSITIVE', 'Khi một điều mình từng thích dần vắng bóng'],
      ['JR_NEG_TOPIC', 'Khi một chuyện hay đi kèm cảm giác nặng lòng'],
      ['JR_POS_KEEP', 'Giữ lại những điều giúp mình thấy tốt hơn'],
    ],
  },
];
