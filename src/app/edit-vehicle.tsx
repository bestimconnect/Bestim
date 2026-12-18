import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { cleanVin, vinOk } from '@/lib/vin';
import { pickOption, useAskBeforeLeaving, useEdited } from '@/lib/sheet';
import { CAR_COLORS } from '@/lib/carColors';
import { vehicleArt } from '@/lib/vehicleArt';
import { LoadingState } from '@/components/EmptyState';
import { DeadEnd } from '@/components/ErrorState';
import { CarSpecs, type Specs } from '@/components/CarSpecs';
import { ColorPicker } from '@/components/ColorPicker';
import { cleanDigits, joinPlate, PlateField, splitPlate } from '@/components/Plate';
import { PageHeader as Header } from '@/components/PageHeader';
import { Button, Card, Field, FooterBar, Group, Item, Note, PressableScale, Section, Text } from '@/components/ui';
import { errorText } from '@/lib/errors';
import { useCarCatalog, useVehicle, vehicleName, type Vehicle } from '@/lib/queries';
import { supabase } from '@/lib/supabase';

const nextYear = new Date().getFullYear() + 1;
const years = Array.from({ length: nextYear - 1970 + 1 }, (_, i) => String(nextYear - i));

// Edit car: make, model, year (Q169; the reading is fixed elsewhere, Q101/Q170), plate, colour, VIN and nickname.
function Form({ vehicle }: { vehicle: Vehicle }) {
  const { t, i18n } = useTranslation();
  const ar = i18n.language === 'ar';
  const catalog = useCarCatalog().data ?? [];
  const [car, setCar] = useState({ make: vehicle.make, model: vehicle.model, carModelId: vehicle.car_model_id, year: vehicle.year, type: vehicle.vehicle_type });
  const qc = useQueryClient();
  const start = splitPlate(vehicle.plate_number);
  const [letters, setLetters] = useState(start.letters);
  const [digits, setDigits] = useState(cleanDigits(start.digits));
  const [vin, setVin] = useState(vehicle.vin ?? '');
  const [color, setColor] = useState<string | null>(vehicle.color);
  const [nickname, setNickname] = useState(vehicle.nickname ?? '');
  const [specs, setSpecs] = useState<Specs>({ fuelType: vehicle.fuel_type as Specs['fuelType'], fuelGrade: vehicle.fuel_grade, transmission: vehicle.transmission as Specs['transmission'] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const edited = useEdited([car, letters, digits, vin, color, nickname, specs]);
  const pass = useAskBeforeLeaving(edited); // Q167
  const brand = catalog.find((b) => b.name_en === car.make);
  const tint = CAR_COLORS.find((x) => x.id === color)?.hex;
  const model = brand?.car_models.find((m) => m.id === car.carModelId);
  const opt = (o: { id: string; name_en: string; name_ar: string }) => ({ id: o.id, label: ar ? o.name_ar : o.name_en, hint: o.name_ar === o.name_en ? undefined : ar ? o.name_en : o.name_ar });

  const pickModel = (b = brand) =>
    pickOption({
      title: t('onboarding.addVehicle.info.model'),
      options: (b?.car_models ?? []).map(opt),
      allowCustom: true,
      onPick: ({ id, label }) => {
        const m = b?.car_models.find((x) => x.id === id);
        setCar((x) => (m ? { ...x, model: m.name_en, carModelId: m.id, type: m.body_type } : { ...x, model: label, carModelId: null }));
      },
    });
  const pickBrand = () =>
    pickOption({
      title: t('onboarding.addVehicle.info.make'),
      options: catalog.map(opt),
      allowCustom: true,
      onPick: ({ id, label }) => {
        const b = catalog.find((x) => x.id === id);
        const make = b?.name_en ?? label;
        if (make === car.make) return;
        setCar((x) => ({ ...x, make, model: '', carModelId: null }));
        setTimeout(() => pickModel(b), 350); // a new brand needs its model
      },
    });
  const pickYear = () => pickOption({ title: t('onboarding.addVehicle.info.year'), options: years.map((y) => ({ id: y, label: y })), allowCustom: false, onPick: ({ label }) => setCar((x) => ({ ...x, year: Number(label) })) });

  const save = async () => {
    setSaving(true);
    setError('');
    const { error: e } = await supabase.from('vehicles').update({ make: car.make, model: car.model, car_model_id: car.carModelId, year: car.year, vehicle_type: car.type, plate_number: joinPlate(letters, digits), color, vin: vin || null, nickname: nickname.trim() || null, fuel_type: specs.fuelType, fuel_grade: specs.fuelGrade, transmission: specs.transmission }).eq('id', vehicle.id);
    setSaving(false);
    if (e) return setError(errorText(e));
    qc.invalidateQueries({ queryKey: ['vehicles'] });
    pass();
    router.back();
  };

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top']}>
      <Header title={t('plate.edit')} sub={vehicleName(vehicle)} />
      {/* Keeps the bottom button above the keyboard; Android is edge-to-edge, so the window no longer shrinks for it (BUG-025). */}
      <KeyboardAvoidingView className="flex-1" behavior="padding">
      <ScrollView showsVerticalScrollIndicator={false} className="flex-1" contentContainerClassName="px-6 pb-6 pt-2" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {/* The picture sits on the chosen colour, so a new colour shows at once (#102). */}
        <View className="mb-4 items-center rounded-[24px] bg-white py-3" style={tint ? { backgroundColor: `${tint}55` } : undefined}>
          <Image source={vehicleArt(car.type)} contentFit="contain" style={{ width: 220, height: 96 }} />
        </View>
        <Group>
          <Item title={t('onboarding.addVehicle.info.make')} chevron={false} onPress={pickBrand} aside={<Text>{brand && ar ? brand.name_ar : car.make}</Text>} />
          <Item title={t('onboarding.addVehicle.info.model')} chevron={false} onPress={() => pickModel()} aside={<Text className={car.model ? '' : 'text-muted'}>{(model && ar ? model.name_ar : car.model) || t('onboarding.addVehicle.info.choose')}</Text>} />
          <Item title={t('onboarding.addVehicle.info.year')} chevron={false} onPress={pickYear} aside={<Text>{String(car.year)}</Text>} />
        </Group>
        <View className="pt-6"><CarSpecs value={specs} onChange={setSpecs} /></View>
        <View className="pt-6"><Section title={t('plate.label')} /></View>
        <Card className="gap-4 p-4">
          <PlateField letters={letters} digits={digits} onChange={(l, d) => (setLetters(l), setDigits(d))} />
          <ColorPicker value={color} onChange={setColor} />
        </Card>
        <View className="pt-6"><Section title={t('plate.details')} /></View>
        <View className="gap-3">
          <Field label={t('vehicles.vin.label')} value={vin} onChangeText={(v) => setVin(cleanVin(v))} autoCapitalize="characters" autoCorrect={false} placeholder={t('vehicles.vin.hint')} error={vinOk(vin) ? undefined : t('vehicles.vin.error')} />
          <Field label={t('onboarding.addVehicle.info.nickname')} value={nickname} onChangeText={setNickname} maxLength={30} />
          {error ? <Note tone="warning" text={error} /> : null}
        </View>
      </ScrollView>
      <FooterBar>
        <Button title={t('plate.save')} onPress={save} loading={saving} disabled={!edited || !car.model || !vinOk(vin)} />
        <PressableScale accessibilityRole="button" onPress={() => router.push({ pathname: '/delete-vehicle', params: { vehicleId: vehicle.id } })} className="min-h-[48px] items-center justify-center">
          <Text variant="label" className="text-danger">{t('vehicles.deleteCar')}</Text>
        </PressableScale>
      </FooterBar>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function EditVehicleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { vehicle, isSuccess } = useVehicle(id);
  if (!vehicle && isSuccess) return <DeadEnd />; // the cars are loaded and this one isn't among them (BUG-057)
  return vehicle ? <Form vehicle={vehicle} /> : <SafeAreaView className="flex-1 bg-paper"><Header title="" /><LoadingState /></SafeAreaView>;
}
