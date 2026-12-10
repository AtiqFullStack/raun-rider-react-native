import TranslatedTextInput from '../i18n/TranslatedTextInput';
import Text from '../i18n/TranslatedText';
import { getOrderType, normalizeTaxiOrder, getTaxiTripStatus } from '../utils/unifiedOrders';
import {
  Modal,
  ScrollView,
  StyleSheet,

  TextInput,
  TouchableOpacity,
  View} from 'react-native';
import React, { use, useCallback, useEffect, useRef, useState } from 'react';
import { useQuotes } from '../context/QuoteContext';
import Header from '../components/common/Header';
import { Colors } from '../constants/Colors';
import { MY_STYLES } from '../constants/myStyles';
import { DollarSvg, GrowSvg, TruckSvg, WalletIcon } from '../utils/config';
import { fontScale, scale } from '../utils/scaling';
import RequestCard from '../components/RequestCard';
import NewOrderCard from '../components/NewOrderCard';
import ActiveOrderCard from '../components/ActiveOrderCard';
import UnifiedOrderCard from '../components/UnifiedOrderCard';

import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import useAxios from '../hooks/useAxios';
import SupportSvg from '../assets/svg/support.svg';
import VehicleSvg from '../assets/svg/vehicle.svg';
import BankSvg from '../assets/svg/bank.svg';
import SettingSvg from '../assets/svg/setting.svg';
import { AppEvents, EVENTS } from '../utils/events';
import { RefreshControl } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import SendQuoteModal from '../components/SendQuoteModal';
import Toast from 'react-native-toast-message';
import OrderDetailModal from '../components/OrderDetailModal';
import { api } from '../services/apiClient';
import PaynowModule from '../utils/PaynowModule';
import paymentService from '../services/paymentService';
import PayementWebView from '../components/PayementWebView';
import { useRoute } from '@react-navigation/native';
import { getCurrentLocation } from '../services/driverLocationTracker';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { onlineCalculator } from '../utils/converter';
import StorageService from '../utils/Storage';
import GlobalStatusBar from '../components/GlobalStatusBar';

export interface OrderUI {
  _id: string;
  customerId: {
    _id: string;
    fullName: string;
    portraitPhoto: string;
  };
  pickup: {
    lat: number;
    lng: number;
    address: string;
  };
  drop: {
    lat: number;
    lng: number;
    address: string;
  };
  package: {
    itemName: string;
    weight: number;
    weightUnit: string;
    description: string;
    photos: Array<{ url: string; description: string }>;
    payer: string;
    paymentMode: string;
  };
  vehicleType: string;
  status: string;
  orderId: string;
  createdAt: string;
  distance: string;
  pickupAddress?: string;
  dropAddress?: string;
  estimatedPrice?: number;
  driverRequestStatus?: 'REQUESTED' | 'ACCEPTED' | 'REJECTED';
  isRequested?: boolean;
  isAccepted?: boolean;
}

interface DashboardData {
  todayEarnings: number;
  totalTrips: number;
  walletBalance: number;
  pendingRequests?: number;
  totalRating?: number;
  totalOnlineMinutes?: number;
}

export default function HomeScreen() {
  const { fcmToken, user, setUser } = useAuth();
  console.log(user)
  const { createPayment, getPaymenStatus } = paymentService();
  const { fetchData, loading } = useAxios();
  const { token, isOnline, setIsOnline } = useAuth();
  const [refreshing, setRefreshing] = React.useState(false);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(
    null,
  );

  const [orders, setOrders] = React.useState<OrderUI[]>([]);
  const navigation = useNavigation();
  const { sentQuotes, addSentQuote } = useQuotes();
  const route = useRoute();


  const [selectedOrderForDetail, setSelectedOrderForDetail] =
    useState<OrderUI | null>(null);

  const [isDetailModalVisible, setIsDetailModalVisible] = useState(false);

  const [selectedOrderForQuote, setSelectedOrderForQuote] =
    React.useState<OrderUI | null>(null);

  const [isReplenishModalVisible, setIsReplenishModalVisible] = useState(false);
  const minimumBalance = 100;
  const currentBalance = dashboardData?.walletBalance ?? 0;
  const topUpAmount = Math.max(minimumBalance - currentBalance, 0);
  const [enteredAmount, setEnteredAmount] = useState(topUpAmount.toFixed(2));
  const [enteredEmail, setEnteredEmail] = useState(user?.email || '');
  const [enteredPhone, setEnteredPhone] = useState(
    user?.phone || user?.phoneNumber || '9122038950',
  );
  const [syncLoading, setSyncLoading] = useState(false);
  const [paydetails, setPayDetails] = useState(null);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paynowInstructions, setPaynowInstructions] = useState('');
  const [paynowPollUrl, setPaynowPollUrl] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<
    'IDLE' | 'PENDING' | 'PAID' | 'FAILED'
  >('IDLE');
  const [paymentResult, setPaymentResult] = useState<{
    success: boolean;
  } | null>(null);
  const pollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(
    null,
  );
  const refreshHomeRef = useRef<() => void>(() => { });

  useEffect(() => {
    const getl = async () => {
      try {
        const loc = await getCurrentLocation()
        console.log(loc)

      } catch (error) {
        console.log(error, 'error')
      }
    }
    getl()
  }, [])
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    let timeout: ReturnType<typeof setTimeout>;

    if (paynowPollUrl && paymentStatus === 'PENDING') {
      interval = setInterval(async () => {
        try {
          const result = await PaynowModule.checkPaymentStatus(paynowPollUrl);
          console.log('Poll result:', JSON.stringify(result));

          if (result.paid === true) {
            clearInterval(interval);
            clearTimeout(timeout); // ✅ cancel the timeout on success
            setPaymentStatus('PAID');
            setPaynowPollUrl('');
            setPaynowInstructions('');
            setPaymentResult({ success: true });
            fetchDashboardData();
          } else if (
            result.status?.toLowerCase().includes('cancelled') ||
            result.status?.toLowerCase().includes('failed')
          ) {
            clearInterval(interval);
            clearTimeout(timeout); // ✅ cancel the timeout on failure too
            setPaymentStatus('FAILED');
            setPaynowPollUrl('');
            setPaymentResult({ success: false });
          }
        } catch (error) {
          console.log('Polling Error (will retry):', error);
        }
      }, 5000);

      timeout = setTimeout(() => {
        clearInterval(interval);
        setPaymentStatus('FAILED');
        setPaynowPollUrl('');
        setPaynowInstructions('');
        setPaymentResult({ success: false });
        Toast.show({
          type: 'error',
          text1: 'Payment Timed Out',
          text2: 'No response received. Please try again.',
        });
      }, 2 * 60 * 1000);

      pollingIntervalRef.current = interval;
    }

    return () => {
      if (interval) clearInterval(interval);
      if (timeout) clearTimeout(timeout); // ✅ this was missing
    };
  }, [paynowPollUrl, paymentStatus]);

  console.log('Ordersdata', orders);


  const syncPendingPayments = async () => {

    try {

      setSyncLoading(true);

      const res = await api.get(
        '/payment/check-all-pending-payments'
      );

      console.log(res.data, 'sync-result');

      fetchDashboardData();

    } catch (error) {

      console.log(error);

    } finally {

      setSyncLoading(false);

    }

  };

  const handleReplenishPayment = async () => {
    setPayDetails(null);
    const amount = parseFloat(enteredAmount);
    if (!enteredPhone || !enteredEmail) {
      Toast.show({ type: 'error', text1: 'Please enter email and phone' });
      return;
    }
    if (isNaN(amount) || amount <= 0) {
      Toast.show({
        type: 'error',
        text1: 'Enter a valid amount greater than 0',
      });
      return;
    }
    try {
      setPaymentLoading(true);
      console.log(
        'Paynow createPayment called with:',
        enteredAmount,
        enteredEmail,
        enteredPhone,
      );

      const resdata = await createPayment({
        type: 'mobile',
        amount: enteredAmount,
      });
      console.log(resdata);
      if (resdata.success) {
        setPayDetails(resdata);
        setIsReplenishModalVisible(false);
      }
      console.log(resdata);

    } catch (error: any) {
      console.log('Paynow Error:', error);
      Toast.show({
        type: 'error',
        text1: 'Payment Error',
        text2: error?.message || error?.toString() || 'Unknown error',
      });
    } finally {
      setPaymentLoading(false);
    }
  };

  const saveToken = async () => {
    try {
      const res = await authService.saveFcmToken(fcmToken);
      console.log(res);
    } catch (error) {
      console.log(error);
    }
  };

  useEffect(() => {
    const subscription = AppEvents.addListener(EVENTS.REFRESH_ORDERS, () =>
      fetchDriverOrders('ACTIVE'),
    );

    return () => {
      subscription.remove();
    };
  }, [token]);
  useEffect(() => {
    if (fcmToken) {
      saveToken();
    }
  }, [fcmToken]);


  // On mount: check online status first, then fetch orders based on result
  useEffect(() => {
    const init = async () => {
      await fetchDashboardData();
      const online = await checkIsOnline();
      // Pass the freshly resolved online status so fetchDriverOrders
      // doesn't read a stale closure value
      fetchDriverOrders('ACTIVE', online);
    };
    init();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchDriverOrders('ACTIVE'), fetchDashboardData()]);
    setRefreshing(false);
  };

  const checkIsOnline = async (): Promise<boolean> => {
    if (!user) return false;
    try {
      const res = await api.get(`/user/auth/get-online?name=${user.firstName}`);
      if (res.data?.success) {
        const online = !!res.data.data.isOnline;
        setIsOnline(online);
        setUser((prev: any) => ({ ...prev, isOnline: online }));
        return online;
      }
    } catch (error) {
      console.log('error hai', error);
    }
    return isOnline;
  };

  const fetchDashboardData = async () => {
    try {
      const res = await api.get('/user/auth/profile');
      console.log('[Dashboard API Response]', res.data);
      
      if (res.data?.success) {
        const driverData = res.data?.data?.driver || res.data?.data;
        console.log('[Dashboard Data Extracted]', driverData);
        
        if (driverData) {
          setDashboardData({
            todayEarnings: driverData.todayEarnings || 0,
            totalTrips: driverData.totalTrips || 0,
            walletBalance: driverData.walletBalance || 0,
            totalRating: driverData.totalRating || 0,
            totalOnlineMinutes: driverData.totalOnlineMinutes || 0,
          });
        }
      }
    } catch (e: any) {
      console.error('[Dashboard Error]', e.message, e.response?.data);
    }
  };

  const statCards = [
    {
      label: "Earned Today",
      value: `$${Number(dashboardData?.todayEarnings || 0).toFixed(2)}`,
      subValue: `Total: $${Number(dashboardData?.totalEarnings || 0).toFixed(2)}`,
      icon: <Text style={{ fontSize: fontScale(17) }}>💰</Text>,
      iconBg: '#22C55E22',
      iconColor: '#22C55E',
      gradient: ['#22C55E', '#16A34A'],
      goto: 'Transactions',
    },
    {
      label: 'Orders Completed',
      value: `${dashboardData?.totalTrips ?? 0}`,
      subValue: 'All time',
      icon: <Text style={{ fontSize: fontScale(17) }}>🚚</Text>,
      iconBg: '#3B82F622',
      iconColor: '#3B82F6',
      gradient: ['#3B82F6', '#1D4ED8'],
      goto: 'History',
    },
    {
      label: 'Average Rating',
      value: `${dashboardData?.totalRating ? dashboardData.totalRating.toFixed(1) : '0.0'}⭐`,
      subValue: `${dashboardData?.totalRating ? '(' + Math.round(dashboardData.totalRating * 10) / 10 + '/5.0)' : '(0/5.0)'}`,
      icon: <Text style={{ fontSize: fontScale(17) }}>⭐</Text>,
      iconBg: '#F59E0B22',
      iconColor: '#F59E0B',
      gradient: ['#F59E0B', '#D97706'],
      goto: 'History',
    },
  ];

  const calculateDistanceKm = (
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ) => {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;

    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  };
  const quickActions = [
    {
      title: 'Support',
      icon: <SupportSvg width={scale(36)} height={scale(36)} />,
    },
    {
      title: 'Vehicle',
      icon: <VehicleSvg width={scale(36)} height={scale(36)} />,
    },
    {
      title: 'Bank',
      icon: <BankSvg width={scale(36)} height={scale(36)} />,
    },
    {
      title: 'Settings',
      icon: <SettingSvg width={scale(36)} height={scale(36)} />,
    },
  ];

  const fetchDriverOrders = async (type: 'ALL' | 'ACTIVE' = 'ALL', currentlyOnline = isOnline) => {
    if (!currentlyOnline) {
      setOrders([]);
      return;
    }
    try {
      const location = await getCurrentLocation();

      const formatOrders = (data: any, forceAccepted = false): OrderUI[] => {
        const items = Array.isArray(data) ? data : data?.orders || [];

        return items.map((raw: any) => {
          const i = normalizeTaxiOrder(raw);
          const isFood = getOrderType(i) === 'food';
          const isParcel = getOrderType(i) === 'parcel';

          const restaurantLocation =
            i.restaurantId?.location || i.restaurantSnapshot?.location || i.orderDetails?.restaurantId?.location || i.serviceDetails?.restaurantId?.location;
          const address = i.deliveryAddress || i.orderDetails?.deliveryAddress || i.serviceDetails?.deliveryAddress;

          let pickup = i.pickup;
          if (!pickup || (!pickup.lat && !pickup.address)) {
            if (isFood) {
              pickup = {
                lat: restaurantLocation?.coordinates?.latitude,
                lng: restaurantLocation?.coordinates?.longitude,
                address: restaurantLocation?.address || i.restaurantId?.name || '',
              };
            } else if (isParcel) {
              const pLoc = i.pickupLocation || i.orderDetails?.pickupLocation || i.serviceDetails?.pickupLocation;
              pickup = {
                lat: pLoc?.latitude,
                lng: pLoc?.longitude,
                address: pLoc?.address || '',
              };
            } else {
              pickup = { lat: 0, lng: 0, address: '' };
            }
          }

          let drop = i.drop;
          if (!drop || (!drop.lat && !drop.address)) {
            if (isFood) {
              drop = {
                lat: address?.latitude,
                lng: address?.longitude,
                address: address?.formattedAddress || address?.street || '',
              };
            } else if (isParcel) {
              const dLoc = i.dropoffLocation || i.orderDetails?.dropoffLocation || i.serviceDetails?.dropoffLocation;
              drop = {
                lat: dLoc?.latitude,
                lng: dLoc?.longitude,
                address: dLoc?.address || '',
              };
            } else {
              drop = { lat: 0, lng: 0, address: '' };
            }
          }

          const hasCoordinates = [pickup.lat, pickup.lng, drop.lat, drop.lng]
            .every(value => typeof value === 'number' && Number.isFinite(value));
          const tripDistanceKm = i.distanceKm ?? (hasCoordinates
            ? calculateDistanceKm(pickup.lat, pickup.lng, drop.lat, drop.lng)
            : undefined);

          const userAuth = i.userAuthId || i.customerId;
          const customerFullName =
            i.customerId?.fullName ||
            userAuth?.fullName ||
            userAuth?.fullPhoneNumber ||
            (userAuth?.countryCode && userAuth?.phoneNumber
              ? `${userAuth.countryCode} ${userAuth.phoneNumber}`
              : null) ||
            address?.contactName ||
            'Customer';

          const orderStatus = i.status || i.orderStatus || 'pending';
          const isAccepted = forceAccepted || i.isAccepted ||
            ['assigned', 'arrived', 'picked_up', 'in_transit', 'out_for_delivery', 'ready', 'confirmed'].includes(
              String(orderStatus).toLowerCase()
            ) ||
            i.driverRequestStatus === 'ACCEPTED';
          console.log(i)
          return {
            ...i,
            _id: i._id,
            orderId: i?.orderDetails?.loadRequestNumber || i.orderNumber || i.loadRequestNumber || i.orderId || i._id,
            status: orderStatus,
            orderStatus,
            isAccepted,
            isSelectedByCustomer: i.isSelectedByCustomer,
            serviceType: getOrderType(i),
            customerId: {
              _id: userAuth?._id || userAuth || '',
              fullName: customerFullName,
              portraitPhoto: userAuth?.portraitPhoto || '',
              phone: userAuth?.phoneNumber || '',
              countryCode: userAuth?.countryCode || '',
              fullPhoneNumber: userAuth?.fullPhoneNumber || '',
            },
            pickup,
            drop,
            totalAmount: getOrderType(i) === 'taxi' && i.totalAmount == null ? undefined : i.totalAmount?.$numberDecimal ?? i.totalAmount ?? i.fare ?? i.finalPrice ?? 0,
            package: i.package || {
              itemName: (i.items || i.loadItems || i.orderDetails?.items || i.orderDetails?.loadItems || i.serviceDetails?.items || i.serviceDetails?.loadItems || [])
                .map((item: any) => item.name ? `${item.name} × ${item.quantity || 1}` : (item.description || 'Item'))
                .join(', ') || (isFood ? 'Food items' : 'Parcel'),
              weight: i.weight?.value || 0,
              weightUnit: i.weight?.unit || '',
              description: i.notes || i.description || '',
              photos: [],
              payer: 'SENDER',
              paymentMode: i.paymentMethod || '',
            },
            distance: typeof tripDistanceKm === 'number' && Number.isFinite(tripDistanceKm)
              ? `${Number(tripDistanceKm.toFixed(2))} KM`
              : (i.distance || ''),
          };
        });
      };

      const res = await fetchData({
        method: 'GET',
        url: '/driver/orders/unified?sourceModel=all',
        params: {
          status: type === 'ACTIVE' ? 'active' : 'all',
          latitude: location.lat,
          longitude: location.long,
        },
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const formatted = formatOrders(res.data, type === 'ACTIVE');
      setOrders(formatted);
    } catch (error: any) {
      console.log('Driver orders error', error);
      const message = error?.response?.data?.message || error?.message || '';
      if (message.toLowerCase().includes('not allowed') || message.toLowerCase().includes('pending')) {
        return;
      }
      Toast.show({
        type: 'error',
        text1: message || 'Failed to fetch orders',
      });
    }
  };

  refreshHomeRef.current = () => {
    checkIsOnline();
    fetchDashboardData();
    fetchDriverOrders('ALL');
  };

  useFocusEffect(
    useCallback(() => {
      refreshHomeRef.current();
    }, []),
  );
  // const visibleOrders = showAllRequests ? orders : orders.slice(0, 1); // 👈 only first request
  const acceptedOrders = orders.filter(
    order =>
      order.isAccepted ||
      order.driverRequestStatus === 'ACCEPTED' ||
      order.status === 'IN_PROGRESS',
  );
  const visibleOrders = orders
    .filter(
      order =>
        order.isAccepted ||
        order.driverRequestStatus === 'ACCEPTED' ||
        order.status === 'IN_PROGRESS',
    )
    .slice(0, 1);
  return (
    <View
      style={{
        backgroundColor: Colors.bg,

        flex: 1,
      }}
    >
      <Header showBadge={true} showBackButton={false} showNotification={false} simpleHeader={false} />
      <ScrollView
        style={MY_STYLES.CONTENT_CONTAINER}
        contentContainerStyle={{ flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[Colors.secondaryDark]} // Android
            tintColor={Colors.secondaryDark} // iOS
          />
        }

      >
        <View style={{ flex: 1 }}>
          {/* ---------- Pending Approval Banner ---------- */}
          {user?.status === 'PENDING' && (
            <View style={styles.pendingBanner}>
              <Text style={styles.pendingBannerText}>
                ⏳ Your account is under review. You'll be able to receive orders once approved.
              </Text>
            </View>
          )}

          {/* --------------------Available Balance------------------------- */}

   
            {/* <View style={[MY_STYLES.CARD, styles.CardContainer]}>
              <View style={styles.iconContainer}>
                <WalletIcon height={fontScale(24)} width={fontScale(22)} />
              </View>

      
              <View style={styles.balanceContent}>
                <View style={styles.balanceRow}>
                  <Text style={styles.balanceLabel}>Wallet Balance</Text>

                  <TouchableOpacity
                    style={styles.syncBtn}
                    onPress={syncPendingPayments}
                    disabled={syncLoading}
                    activeOpacity={0.8}
                  >
                    {syncLoading ? (
                      <Ionicons name="sync" size={scale(16)} color={Colors.black} style={{ transform: [{ rotate: '45deg' }] }} />
                    ) : (
                      <Ionicons name="sync-outline" size={scale(16)} color={Colors.black} />
                    )}
                  </TouchableOpacity>
                </View>
                <View style={styles.balanceRow}>
                  <Text style={styles.balanceAmount} numberOfLines={1}>
                    ${(dashboardData?.walletBalance ?? 0).toFixed(2)}
                  </Text>

                 
                </View>
              </View>

              <TouchableOpacity
                style={styles.replenishBtn}
                onPress={() => setIsReplenishModalVisible(true)}
              >
                <Text style={styles.replenishText}>REPLENISH</Text>
              </TouchableOpacity>




            </View> */}
    



          {/* ── Stat Cards - Horizontal Scrollable ── */}
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            style={styles.statsScrollView}
            contentContainerStyle={styles.statsGrid}
          >
            {statCards.map((card, i) => (
              <TouchableOpacity
                key={i}
                activeOpacity={0.85}
                style={styles.statCard}
                onPress={() => card.goto && navigation.navigate(card.goto as never)}
              >
                {/* Gradient background */}
                <View style={[styles.cardGradient, { 
                  backgroundColor: card.gradient ? card.gradient[0] : card.iconColor,
                  opacity: 0.08 
                }]} />

                {/* Icon */}
                <View style={[styles.statIconBox, { backgroundColor: card.iconBg }]}>
                  {card.icon}
                </View>

                {/* Content */}
                <View style={styles.statContent}>
                  <Text style={styles.statLabel} numberOfLines={1}>{card.label}</Text>
                  <Text style={styles.statValue} numberOfLines={1}>{card.value}</Text>
                  {card.subValue && <Text style={styles.statSubValue} numberOfLines={1}>{card.subValue}</Text>}
                </View>

                {/* Badge for top right */}
                {card.goto && (
                  <View style={styles.cardBadge}>
                    <Text style={styles.cardBadgeText}>→</Text>
                  </View>
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* ── Active Orders / Empty State ── */}
          {(() => {
            const activeOrders = orders.filter(
              o =>
                o.driverId != null &&
                (
                  o.isAccepted ||
                  o.driverRequestStatus === 'ACCEPTED' ||
                  [
                    'assigned',
                    'picked_up',
                    'in_transit',
                    'out_for_delivery',
                    'ready',
                    'in_progress',
                  ].includes(
                    String(o.orderStatus || o.status).toLowerCase(),
                  )
                ),
            );
            
            return (
              <View style={{ marginTop: scale(20) }}>
                {activeOrders.length > 0 ? (
                  <>
                    {/* section header */}
                    <View style={styles.sectionHeader}>
                      <View style={styles.sectionDotWrap}>
                        <View style={[styles.sectionDotOuter, { borderColor: '#22C55E' }]}>
                          <View style={[styles.sectionDotInner, { backgroundColor: '#22C55E' }]} />
                        </View>
                      </View>
                      <Text style={styles.sectionTitle}>Active Orders</Text>
                      <View style={styles.sectionBadge}>
                        <Text style={styles.sectionBadgeText}>{activeOrders.length}</Text>
                      </View>
                    </View>

                    {activeOrders.map(item => (
                      <ActiveOrderCard
                        key={item._id}
                        orderId={item.orderId || item._id}
                        serviceType={getOrderType(item)}
                        customerName={item.customerId?.fullName || '—'}
                        pickupAddress={item.pickup?.address || '—'}
                        dropAddress={item.drop?.address || '—'}
                        distance={item.distance}
                        totalAmount={item.totalAmount?.$numberDecimal ?? item.totalAmount ?? item.finalPrice}
                        currency={item.currency}
                        orderStatus={item.orderStatus || item.status || 'confirmed'}
                        paymentStatus={item.paymentStatus}
                        createdAt={item.createdAt}
                        onPress={() => {
                          setSelectedOrderForDetail(item);
                          setIsDetailModalVisible(true);
                        }}
                        onGoToTrip={async () => {
                          await StorageService.setItem('tripId', item._id)
                          navigation.navigate('RideDetails' as never, {
                            order: {
                              ...item,
                              tripId: item.tripId,
                              tripStatus: getOrderType(item) === 'taxi' ? getTaxiTripStatus(item) : item.tripStatus || 'CREATED',
                            },
                          } as never);
                        }}
                      />
                    ))}
                  </>
                ) : (
                  <View style={styles.emptyStateContainer}>
                    <View style={styles.emptyStateIconBox}>
                      <Ionicons 
                        name="rocket-outline" 
                        size={scale(48)} 
                        color={Colors.secondaryDark}
                      />
                    </View>
                    <Text style={styles.emptyStateTitle}>No Active Orders</Text>
                    <Text style={styles.emptyStateSubtitle}>
                      {isOnline 
                        ? 'You\'re online and ready! New orders will appear here.'
                        : 'Go online to start receiving orders.'}
                    </Text>
                    
                    <View style={styles.quickActionsContainer}>
                      <TouchableOpacity 
                        style={[styles.quickActionBtn, { backgroundColor: Colors.secondaryDark }]}
                        onPress={() => navigation.navigate('AllOrders' as never)}
                        activeOpacity={0.8}
                      >
                        <Ionicons 
                          name="document-outline" 
                          size={scale(18)} 
                          color={Colors.white}
                          style={{ marginRight: scale(8) }}
                        />
                        <Text style={styles.quickActionText}>Browse Orders</Text>
                      </TouchableOpacity>
                      
                      <TouchableOpacity 
                        style={[styles.quickActionBtn, { backgroundColor: Colors.yellowish }]}
                        onPress={() => navigation.navigate('History' as never)}
                        activeOpacity={0.8}
                      >
                        <Ionicons 
                          name="time-outline" 
                          size={scale(18)} 
                          color={Colors.white}
                          style={{ marginRight: scale(8) }}
                        />
                        <Text style={styles.quickActionText}>View History</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            );
          })()}

          {/* ── New Requests / Waiting Orders ── */}
          {/* {(() => {
            const waitingOrders = orders.filter(
              o =>
                !o.isAccepted &&
                o.driverRequestStatus !== 'ACCEPTED' &&
                !['assigned', 'arrived', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'cancelled'].includes(
                  String(o.orderStatus || o.status).toLowerCase(),
                ),
            );
            if (waitingOrders.length === 0) return null;
            return (
              <View style={{ marginTop: scale(20) }}>
        
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionDotWrap}>
                    <View style={[styles.sectionDotOuter, { borderColor: '#3B82F6' }]}>
                      <View style={[styles.sectionDotInner, { backgroundColor: '#3B82F6' }]} />
                    </View>
                  </View>
                  <Text style={styles.sectionTitle}>New Requests</Text>
                  <View style={[styles.sectionBadge, { backgroundColor: '#EFF6FF' }]}>
                    <Text style={[styles.sectionBadgeText, { color: '#3B82F6' }]}>{waitingOrders.length}</Text>
                  </View>
                </View>

                {waitingOrders.map(item => (
                  <UnifiedOrderCard
                    key={item._id}
                    _id={item._id}
                    _orderType={item.serviceType === 'food' ? 'food' : 'parcel'}
                    orderNumber={item.orderId || item.orderNumber || item.loadRequestNumber}
                    serviceType={item.serviceType || item.serviceId?.serviceType || item?.serviceId?.name}
                    serviceName={item.serviceId?.name}
                    status={item.orderStatus || item.status || 'pending'}
                    createdAt={item.createdAt}
                    pickupAddress={item.pickup?.address || 'Pickup location'}
                    dropAddress={item.drop?.address || 'Drop location'}
                    totalAmount={item.totalAmount?.$numberDecimal ?? item.totalAmount ?? item.finalPrice ?? item.estimatedPrice}
                    currency={item.currency || 'BND'}
                    distance={item.distance}
                    isAccepted={item.isAccepted}
                    isSelectedByCustomer={item.isSelectedByCustomer}
                    driverId={item.driverId}
                    onGoToTrip={async () => {
                      await StorageService.setItem('tripId', item._id);
                      navigation.navigate('RideDetails' as never, {
                        order: {
                          ...item,
                          tripId: item.tripId || item._id,
                          tripStatus: getOrderType(item) === 'taxi' ? getTaxiTripStatus(item) : item.tripStatus || 'CREATED',
                        },
                      } as never);
                    }}
                    onPress={() => {
                      if (item.serviceType === 'parcel' && item.status === 'quoting' && !item.isSelectedByCustomer) {
                        setSelectedOrderForQuote(item);
                      } else {
                        setSelectedOrderForDetail(item);
                        setIsDetailModalVisible(true);
                      }
                    }}
                    onAccept={() => {
                      fetchDriverOrders('ALL');
                    }}
                    onIgnore={() => {
                      setOrders(prev => prev.filter(o => o._id !== item._id));
                    }}
                  />
                ))}
              </View>
            );
          })()} */}


          {selectedOrderForQuote && (
            <SendQuoteModal
              visible={true}
              onClose={() => setSelectedOrderForQuote(null)}
              orderMongoId={selectedOrderForQuote._id}
              orderDetails={{
                distance: selectedOrderForQuote.distance,
                weight: selectedOrderForQuote.package.weight,
                itemName: selectedOrderForQuote.package.itemName,
                weightUnit: selectedOrderForQuote.package.weightUnit,
              }}
              defaultPrice={selectedOrderForQuote.estimatedPrice}
              alreadySent={
                selectedOrderForQuote.driverRequestStatus === 'REQUESTED' ||
                sentQuotes.includes(selectedOrderForQuote._id)
              }
              onQuoteSuccess={orderId => addSentQuote(orderId)}
            />
          )}

          {selectedOrderForDetail && (
            <OrderDetailModal
              visible={isDetailModalVisible}
              order={selectedOrderForDetail}
              sentQuotes={sentQuotes}
              onClose={() => {
                setIsDetailModalVisible(false);
                setSelectedOrderForDetail(null);
              }}
            />
          )}
        </View>

      </ScrollView>

      <Modal
        visible={isReplenishModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsReplenishModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              keyboardVerticalOffset={Platform.OS === 'ios' ? 40 : 20}
              style={{ width: '100%' }}
            >
              <View style={styles.modalContainer}>
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{
                    paddingBottom: scale(30),
                  }}
                >
                  <Text style={styles.modalTitle}>Replenish Balance</Text>

                  <View style={styles.balanceInfoRow}>
                    <View
                      style={[
                        styles.balanceInfoCard,
                        styles.currentBalanceCard,
                      ]}
                    >
                      <Text style={styles.balanceCardLabel}>Current</Text>

                      <Text style={styles.balanceCardAmount}>
                        ${currentBalance.toFixed(2)}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.inputLabel}>Email</Text>

                  <View style={styles.amountInputContainer}>
                    <TranslatedTextInput
                      value={enteredEmail}
                      onChangeText={setEnteredEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      style={[styles.amountInput, { paddingLeft: 0 }]}
                      placeholder="Enter email"
                      placeholderTextColor="#999"
                    />
                  </View>

                  <Text style={styles.inputLabel}>Phone</Text>

                  <View style={styles.amountInputContainer}>
                    <TranslatedTextInput
                      value={enteredPhone}
                      onChangeText={setEnteredPhone}
                      keyboardType="phone-pad"
                      style={[styles.amountInput, { paddingLeft: 0 }]}
                      placeholder="Enter phone"
                      placeholderTextColor="#999"
                    />
                  </View>

                  <Text style={styles.inputLabel}>Top-up Amount</Text>

                  <View style={styles.amountInputContainer}>
                    <Text style={styles.dollarSign}>$</Text>

                    <TranslatedTextInput
                      value={enteredAmount}
                      onChangeText={setEnteredAmount}
                      keyboardType="numeric"
                      style={styles.amountInput}
                      placeholder="0.00"
                      placeholderTextColor="#999"
                    />
                  </View>

                  <View style={styles.modalButtonRow}>
                    <TouchableOpacity
                      style={styles.cancelButton}
                      onPress={() =>
                        setIsReplenishModalVisible(false)
                      }
                    >
                      <Text style={styles.cancelButtonText}>
                        Cancel
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.confirmButton,
                        paymentLoading && { opacity: 0.7 },
                      ]}
                      onPress={handleReplenishPayment}
                      disabled={paymentLoading}
                    >
                      <Text style={styles.confirmButtonText}>
                        {paymentLoading
                          ? 'Processing...'
                          : 'Confirm'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
      {paydetails && (
        <PayementWebView
          onRefresh={fetchDashboardData}
          data={paydetails}
          onClose={() => setPayDetails(null)}
          params={route.params}
        />
      )}
      <Modal
        visible={paymentStatus === 'PENDING'}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setPaymentStatus('IDLE');
          setPaynowPollUrl('');
          if (pollingIntervalRef.current)
            clearInterval(pollingIntervalRef.current);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>Complete Payment</Text>
            <Text style={[styles.modalSubTitle, { marginBottom: scale(8) }]}>
              {paynowInstructions ||
                'Follow the EcoCash prompt on your phone to complete payment.'}
            </Text>
            <Text style={[styles.modalSubTitle, { color: Colors.Textgray }]}>
              Waiting for payment confirmation...
            </Text>
            <TouchableOpacity
              style={[styles.cancelButton, { marginTop: scale(16) }]}
              onPress={() => {
                setPaymentStatus('IDLE');
                setPaynowPollUrl('');
                if (pollingIntervalRef.current)
                  clearInterval(pollingIntervalRef.current);
              }}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <Modal
        visible={!!paymentResult}
        transparent
        animationType="fade"
        onRequestClose={() => setPaymentResult(null)}
      >
        <View style={styles.resultOverlay}>
          <View style={styles.resultCard}>
            <View
              style={[
                styles.resultIconCircle,
                {
                  backgroundColor: paymentResult?.success
                    ? '#22C55E22'
                    : '#EF444422',
                },
              ]}
            >
              <Text style={styles.resultIconText}>
                {paymentResult?.success ? '✓' : '✕'}
              </Text>
            </View>
            <Text style={styles.resultTitle}>
              {paymentResult?.success ? 'Payment Successful' : 'Payment Failed'}
            </Text>
            {paymentResult?.success ? (
              <Text style={styles.resultSubText}>
                Your wallet has been topped up successfully.
              </Text>
            ) : (
              <Text style={styles.resultSubText}>
                Your payment was not completed. Please try again.
              </Text>
            )}
            <TouchableOpacity
              style={[
                styles.resultBtn,
                {
                  backgroundColor: paymentResult?.success
                    ? '#22C55E'
                    : Colors.secondaryDark,
                },
              ]}
              onPress={() => {
                setPaymentResult(null);
                setPaymentStatus('IDLE');
              }}
            >
              <Text style={styles.resultBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  CardContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderStyle: 'dashed',
    borderWidth: fontScale(1),
    borderColor: Colors.secondaryDark,
    marginVertical: 6,
    padding: scale(12),
    borderRadius: 10,
    backgroundColor: Colors.white,
  },
  pendingBanner: {
    backgroundColor: '#FFF8E1',
    borderLeftWidth: 4,
    borderLeftColor: '#F59E0B',
    borderRadius: scale(8),
    padding: scale(12),
    marginVertical: scale(8),
  },
  pendingBannerText: {
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(13),
    color: '#92400E',
    lineHeight: fontScale(20),
  },

  balanceContent: {
    flex: 1, // 🔥 THIS FIXES OVERLAP
    marginHorizontal: scale(10),
  },

  balanceLabel: {
    fontSize: fontScale(14),
    fontFamily: 'Rubik-Regular',
    color: Colors.Textgray,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  balanceAmount: {
    fontSize: fontScale(20),
    fontFamily: 'Rubik-SemiBold',
    color: Colors.black,
    marginRight: scale(6),
  },
  replenishBtn: {
    backgroundColor: Colors.secondaryDark,
    borderRadius: scale(6),
    paddingHorizontal: scale(10),
    height: scale(32),
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(4),
  },
  replenishText: {
    fontFamily: 'Rubik-Medium',
    fontSize: fontScale(11),
    color: Colors.white,
  },
  statsScrollView: {
    height: scale(120),
    maxHeight:scale(140)
  },
  statsGrid: {
    flexDirection: 'row',
    gap: scale(10),
    paddingHorizontal: scale(12),
    paddingVertical: scale(4),
  },
  statCard: {
    backgroundColor: Colors.white,
    borderRadius: scale(14),
    padding: scale(10),
    minWidth:"30%",
    // width: scale(120),
    // height: scale(110),
    overflow: 'hidden',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  cardGradient: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    borderRadius: scale(18),
  },
  accentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    borderTopLeftRadius: scale(16),
    borderBottomLeftRadius: scale(16),
  },
  statIconBox: {
    width: scale(30),
    height: scale(32),
    borderRadius: scale(50),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: scale(6),
    zIndex: 1,
  },
  statContent: {
    zIndex: 1,
    flex: 1,
  },
  statValue: {
    fontFamily: 'Rubik-Bold',
    fontSize: fontScale(16),
    color: Colors.black,
    marginBottom: scale(1),
    lineHeight: fontScale(18),
  },
  statSubValue: {
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(9),
    color: Colors.Textgray,
    marginTop: scale(1),
    lineHeight: fontScale(12),
  },
  statLabel: {
    fontFamily: 'Rubik-Medium',
    fontSize: fontScale(8),
    color: Colors.Textgray,
    marginBottom: scale(4),
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  cardBadge: {
    position: 'absolute',
    top: scale(4),
    right: scale(4),
    width: scale(24),
    height: scale(24),
    borderRadius: scale(12),
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  cardBadgeText: {
    fontFamily: 'Rubik-SemiBold',
    fontSize: fontScale(12),
    color: Colors.Textgray,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: scale(20),
    borderTopRightRadius: scale(20),
    padding: scale(20),
  },
  modalTitle: {
    fontFamily: 'Rubik-SemiBold',
    fontSize: fontScale(18),
    color: Colors.black,
    marginBottom: scale(16),
    textAlign: 'center',
  },
  modalSubTitle: {
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(14),
    color: Colors.black,
    marginBottom: scale(16),
    textAlign: 'center',
  },
  balanceInfoRow: {
    flexDirection: 'row',
    gap: scale(12),
    marginBottom: scale(16),
  },
  balanceInfoCard: {
    flex: 1,
    backgroundColor: Colors.white,
    flexDirection: "row",
    justifyContent: "space-between",
    borderRadius: scale(16),
    padding: scale(14),
    shadowColor: '#b0b0c0',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  currentBalanceCard: {
    backgroundColor: Colors.bg,
    shadowColor: '#b0b0c0',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
  balanceCardLabel: {
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(17),
    color: Colors.Textgray,
    marginBottom: scale(4),
  },
  balanceCardAmount: {
    fontFamily: 'Rubik-SemiBold',
    fontSize: fontScale(18),
    color: Colors.black,
    textAlign: "center"
  },
  inputLabel: {
    fontFamily: 'Rubik-Medium',
    fontSize: fontScale(13),
    color: Colors.black,
    marginBottom: scale(8),
  },
  amountInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: scale(10),
    paddingHorizontal: scale(12),
    marginBottom: scale(16),
    backgroundColor: Colors.white,
  },
  dollarSign: {
    fontFamily: 'Rubik-SemiBold',
    fontSize: fontScale(16),
    color: Colors.black,
    marginRight: scale(4),
  },
  amountInput: {
    flex: 1,
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(16),
    color: Colors.black,
    paddingVertical: scale(10),
  },
  modalButtonRow: {
    flexDirection: 'row',
    gap: scale(12),
    marginTop: scale(8),
  },
  cancelButton: {
    flex: 1,
    backgroundColor: Colors.bg,
    borderRadius: scale(10),
    paddingVertical: scale(12),
    alignItems: 'center',
  },
  cancelButtonText: {
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(14),
    color: Colors.black1,
  },
  confirmButton: {
    flex: 1,
    backgroundColor: Colors.secondaryDark,
    borderRadius: scale(10),
    paddingVertical: scale(12),
    alignItems: 'center',
  },
  confirmButtonText: {
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(14),
    color: Colors.white,
  },
  resultOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: scale(30),
  },
  resultCard: {
    backgroundColor: Colors.white,
    borderRadius: scale(20),
    padding: scale(24),
    width: '100%',
    alignItems: 'center',
  },
  resultIconCircle: {
    width: scale(64),
    height: scale(64),
    borderRadius: scale(32),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: scale(16),
  },
  resultIconText: {
    fontSize: fontScale(28),
    fontFamily: 'Rubik-SemiBold',
    color: Colors.black,
  },
  resultTitle: {
    fontFamily: 'Rubik-SemiBold',
    fontSize: fontScale(18),
    color: Colors.black,
    marginBottom: scale(20),
  },
  resultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    paddingVertical: scale(8),
  },
  resultDivider: {
    width: '100%',
    height: 1,
    backgroundColor: '#E5E7EB',
  },
  resultLabel: {
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(13),
    color: Colors.Textgray,
  },
  resultValue: {
    fontFamily: 'Rubik-SemiBold',
    fontSize: fontScale(14),
    color: Colors.black,
    flexShrink: 1,
    textAlign: 'right',
    marginLeft: scale(8),
  },
  resultSubText: {
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(13),
    color: Colors.Textgray,
    textAlign: 'center',
    marginBottom: scale(8),
  },
  resultBtn: {
    marginTop: scale(20),
    width: '100%',
    paddingVertical: scale(12),
    borderRadius: scale(10),
    alignItems: 'center',
  },
  resultBtnText: {
    fontFamily: 'Rubik-SemiBold',
    fontSize: fontScale(14),
    color: Colors.white,
  },

  actionBtnsRow: {
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: scale(6),
  },
  syncBtn: {
    // backgroundColor: Colors.primary,
    paddingLeft: 10,
    borderRadius: scale(8),
    justifyContent: 'center',
    alignItems: 'center',
  },

  // ── section headers ──────────────────────────────────────────────────────
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(8),
    marginBottom: scale(14),
  },
  sectionDotWrap: { justifyContent: 'center', alignItems: 'center' },
  sectionDotOuter: {
    borderWidth: 1.5,
    height: scale(20),
    width: scale(20),
    borderRadius: scale(10),
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionDotInner: {
    width: scale(11),
    height: scale(11),
    borderRadius: scale(6),
  },
  sectionTitle: {
    fontFamily: 'Baloo2-ExtraBold',
    fontSize: scale(16),
    color: Colors.black,
    flex: 1,
  },
  sectionBadge: {
    backgroundColor: '#E7F7F0',
    borderRadius: scale(20),
    paddingHorizontal: scale(10),
    paddingVertical: scale(3),
  },
  sectionBadgeText: {
    fontFamily: 'Rubik-SemiBold',
    fontSize: fontScale(12),
    color: Colors.green,
  },

  // ── empty state ───────────────────────────────────────────────────────────
  emptyStateContainer: {
    alignItems: 'center',
    paddingVertical: scale(40),
    paddingHorizontal: scale(20),
    backgroundColor: Colors.lightgreen,
    borderRadius: scale(16),
    borderWidth: 1,
    borderColor: Colors.green,
    borderStyle: 'dashed',
  },
  emptyStateIconBox: {
    width: scale(64),
    height: scale(64),
    borderRadius: scale(32),
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: scale(16),
    borderWidth: 2,
    borderColor: Colors.secondaryDark,
  },
  emptyStateTitle: {
    fontFamily: 'Rubik-SemiBold',
    fontSize: fontScale(16),
    color: Colors.black,
    marginBottom: scale(8),
    textAlign: 'center',
  },
  emptyStateSubtitle: {
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(13),
    color: Colors.Textgray,
    textAlign: 'center',
    marginBottom: scale(20),
    lineHeight: fontScale(18),
  },
  quickActionsContainer: {
    width: '100%',
    gap: scale(12),
  },
  quickActionBtn: {
    paddingVertical: scale(12),
    paddingHorizontal: scale(16),
    borderRadius: scale(10),
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  quickActionText: {
    fontFamily: 'Rubik-Medium',
    fontSize: fontScale(13),
    color: Colors.white,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: scale(24),
    backgroundColor: Colors.bg,
    borderRadius: scale(12),
  },
  emptyText: {
    fontFamily: 'Rubik-Regular',
    fontSize: fontScale(14),
    color: Colors.Textgray,
  },
});
