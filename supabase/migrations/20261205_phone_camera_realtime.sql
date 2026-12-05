-- Private Broadcast: only the signed-in Vision X account can exchange ICE/SDP
-- for its randomly generated camera pairing topic.
create policy "visionx_phone_camera_receive_own"
on realtime.messages
for select to authenticated
using (
  extension = 'broadcast'
  and split_part((select realtime.topic()), ':', 1) = 'visionx-phone-camera'
  and split_part((select realtime.topic()), ':', 2) = (select auth.uid())::text
  and split_part((select realtime.topic()), ':', 3) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and split_part((select realtime.topic()), ':', 4) = ''
);

create policy "visionx_phone_camera_send_own"
on realtime.messages
for insert to authenticated
with check (
  extension = 'broadcast'
  and split_part((select realtime.topic()), ':', 1) = 'visionx-phone-camera'
  and split_part((select realtime.topic()), ':', 2) = (select auth.uid())::text
  and split_part((select realtime.topic()), ':', 3) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and split_part((select realtime.topic()), ':', 4) = ''
);
